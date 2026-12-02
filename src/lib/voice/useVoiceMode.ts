/**
 * useVoiceMode — React hook combining VoiceRecognition, CommandParser, and TextToSpeech
 * for hands-free cooking control.
 *
 * Spec: vision_and_spec/22-voice-mode.txt §3-§4
 */
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { useCookingStore } from '@/store/cookingStore'
import {
	VoiceRecognition,
	isVoiceSupported,
	speechLocaleForUiLocale,
} from './VoiceRecognition'
import {
	parseCommand,
	type ParsedCommand,
	type VoiceAction,
} from './CommandParser'
import { getTextToSpeech, isTTSSupported } from './TextToSpeech'
import {
	getKitchenAudioCoordinator,
	type KitchenAudioChannel,
	type KitchenAudioInterruption,
} from './KitchenAudioCoordinator'
import { useKitchenAudio } from './useKitchenAudio'
import { DEFAULT_WAKE_WORD, extractWakeWordCommand } from './wakeWord'

export interface VoiceEvent {
	type: 'command' | 'unrecognized' | 'error' | 'low-confidence' | 'wake-word'
	message: string
	icon?: string
	transcript?: string
}

export interface UseVoiceModeReturn {
	/** Whether the browser supports voice recognition */
	isSupported: boolean
	/** Whether currently listening */
	isListening: boolean
	/** Toggle push-to-talk listening on/off */
	toggleListening: () => void
	/** Start always-on continuous listening (auto-restarts on end) */
	startContinuous: (options?: { force?: boolean }) => void
	/** Stop continuous listening */
	stopContinuous: () => void
	/** Whether in continuous listening mode */
	isContinuous: boolean
	/** Whether continuous mode heard the wake word and awaits a command */
	wakeWordArmed: boolean
	/** Latest voice event for toast display */
	lastEvent: VoiceEvent | null
	/** Whether TTS is available */
	hasTTS: boolean
	/** Speak text via TTS */
	speak: (
		text: string,
		options?: {
			channel?: KitchenAudioChannel
			dedupeKey?: string
			interruption?: KitchenAudioInterruption
			language?: string
		},
	) => Promise<void>
	isSpeaking: boolean
	spokenGuidanceEnabled: boolean
	guidanceChoiceMade: boolean
	chooseSpokenGuidance: (enabled: boolean) => void
	stopSpokenGuidance: () => void
	/** Whether help overlay should show */
	showHelp: boolean
	setShowHelp: (show: boolean) => void
}

interface UseVoiceModeOptions {
	/** Adds cook-owned context to a spoken reread without changing recipe text. */
	getStepNote?: (stepNumber: number) => string | undefined
}

let microphonePermissionDenied = false
let voiceAutoStartEnabled = false

export function useVoiceMode(
	options: UseVoiceModeOptions = {},
): UseVoiceModeReturn {
	const getStepNote = options.getStepNote
	const locale = useLocale()
	const t = useTranslations('cooking')
	const [isListening, setIsListening] = useState(false)
	const [isContinuous, setIsContinuous] = useState(false)
	const [wakeWordArmed, setWakeWordArmed] = useState(false)
	const [lastEvent, setLastEvent] = useState<VoiceEvent | null>(null)
	const [showHelp, setShowHelp] = useState(false)
	const recognitionRef = useRef<VoiceRecognition | null>(null)
	const audio = useKitchenAudio()

	// Refs for stable callbacks in continuous mode (avoids stale closures)
	const continuousResultRef = useRef<
		(transcript: string, confidence: number) => void
	>(() => {})
	const wakeWordTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
	const handleErrorRef = useRef<(error: string) => void>(() => {})

	const {
		session,
		recipe,
		navigateToStep,
		completeStep,
		startTimer,
		skipTimer,
		getTimerRemaining,
		interactionMode,
		setInteractionMode,
	} = useCookingStore()

	const supported = isVoiceSupported()
	const hasTTS = isTTSSupported()
	const handleListeningChange = useCallback((listening: boolean) => {
		setIsListening(listening)
		if (listening) {
			voiceAutoStartEnabled = true
			microphonePermissionDenied = false
		}
	}, [])

	const speak = useCallback(
		async (
			text: string,
			options?: {
				channel?: KitchenAudioChannel
				dedupeKey?: string
				interruption?: KitchenAudioInterruption
				language?: string
			},
		) => {
			if (!hasTTS) return
			try {
				await getTextToSpeech().speak(text, {
					...options,
					language: options?.language ?? speechLocaleForUiLocale(locale),
				})
			} catch {
				// TTS errors are non-critical
			}
		},
		[hasTTS, locale],
	)

	const formatTimeRemaining = useCallback(
		(seconds: number): string => {
			const mins = Math.floor(seconds / 60)
			const secs = seconds % 60
			if (mins === 0) return t('voiceSecondsRemaining', { count: secs })
			if (secs === 0) return t('voiceMinutesRemaining', { count: mins })
			return t('voiceMinutesAndSecondsRemaining', {
				minutes: mins,
				seconds: secs,
			})
		},
		[t],
	)

	const executeCommand = useCallback(
		async (cmd: ParsedCommand) => {
			if (!session || !recipe) {
				setLastEvent({ type: 'error', message: 'No active cooking session' })
				return
			}
			const currentStep = session.currentStep ?? 1
			const totalSteps = recipe.steps?.length ?? 0
			const stepData = recipe?.steps?.find(s => s.stepNumber === currentStep)

			const action: VoiceAction = cmd.action

			switch (action) {
				case 'NEXT_STEP':
					if (currentStep >= totalSteps) {
						setLastEvent({
							type: 'command',
							message: t('voiceAlreadyLastStep'),
							icon: '🏁',
						})
						await speak(t('voiceAlreadyLastStep'))
					} else {
						await navigateToStep('next')
						setLastEvent({
							type: 'command',
							message: t('voiceStepMoving', { step: currentStep + 1 }),
							icon: cmd.icon,
						})
					}
					break

				case 'PREV_STEP':
					if (currentStep <= 1) {
						setLastEvent({
							type: 'command',
							message: t('voiceAlreadyFirstStep'),
							icon: '1️⃣',
						})
						await speak(t('voiceAlreadyFirstStep'))
					} else {
						await navigateToStep('previous')
						setLastEvent({
							type: 'command',
							message: t('voiceStepGoingBack', { step: currentStep - 1 }),
							icon: cmd.icon,
						})
					}
					break

				case 'START_TIMER':
					if (stepData?.timerSeconds) {
						await startTimer(currentStep)
						setLastEvent({
							type: 'command',
							message: t('voiceTimerStarted', {
								minutes: Math.ceil(stepData.timerSeconds / 60),
							}),
							icon: cmd.icon,
						})
					} else {
						setLastEvent({
							type: 'command',
							message: t('voiceNoTimerForStep'),
							icon: '⏱️',
						})
						await speak(t('voiceNoTimerForStep'))
					}
					break

				case 'STOP_TIMER':
					await skipTimer(currentStep)
					setLastEvent({
						type: 'command',
						message: t('voiceTimerCancelled'),
						icon: cmd.icon,
					})
					break

				case 'READ_STEP': {
					const description = stepData?.description || t('voiceNoInstructions')
					const note = getStepNote?.(currentStep)
					const text = note ? `${note} ${description}` : description
					setLastEvent({
						type: 'command',
						message: t('voiceReadingStep'),
						icon: cmd.icon,
					})
					await speak(text)
					break
				}

				case 'TIME_LEFT': {
					const remaining = getTimerRemaining(currentStep)
					if (remaining !== null && remaining > 0) {
						const timeText = formatTimeRemaining(remaining)
						setLastEvent({ type: 'command', message: timeText, icon: cmd.icon })
						await speak(timeText)
					} else {
						setLastEvent({
							type: 'command',
							message: t('voiceNoActiveTimer'),
							icon: '⏰',
						})
						await speak(t('voiceNoTimerRunning'))
					}
					break
				}

				case 'COMPLETE_STEP':
					await completeStep(currentStep)
					setLastEvent({
						type: 'command',
						message: t('voiceStepCompleted', { step: currentStep }),
						icon: cmd.icon,
					})
					break

				case 'SHOW_HELP':
					setShowHelp(true)
					setLastEvent({
						type: 'command',
						message: t('voiceShowingCommands'),
						icon: cmd.icon,
					})
					break

				case 'TOGGLE_MESSY_HANDS': {
					const entering = interactionMode !== 'MESSY_HANDS'
					setInteractionMode(entering ? 'MESSY_HANDS' : 'ACTIVE')
					setLastEvent({
						type: 'command',
						message: entering
							? t('voiceMessyHandsActive')
							: t('voiceTouchRestored'),
						icon: entering ? '🙌' : '✋',
					})
					if (entering) {
						await speak(t('voiceMessyHandsActive'), {
							channel: 'user-request',
							dedupeKey: 'messy-hands-entering',
							interruption: 'interrupt',
						})
					} else {
						await speak(t('voiceTouchRestored'), {
							channel: 'user-request',
							dedupeKey: 'messy-hands-leaving',
							interruption: 'interrupt',
						})
					}
					break
				}

				case 'MUTE_GUIDANCE':
					audio.stopSpokenGuidance()
					setLastEvent({
						type: 'command',
						message: t('voiceGuidanceMuted'),
						icon: cmd.icon,
					})
					break

				case 'RESUME_GUIDANCE':
					audio.chooseSpokenGuidance(true)
					setLastEvent({
						type: 'command',
						message: t('voiceGuidanceResumed'),
						icon: cmd.icon,
					})
					await speak(t('voiceGuidanceResumed'), {
						channel: 'user-request',
						dedupeKey: 'guidance-resumed',
						interruption: 'interrupt',
					})
					break
			}
		},
		[
			session,
			recipe,
			navigateToStep,
			completeStep,
			startTimer,
			skipTimer,
			getTimerRemaining,
			speak,
			formatTimeRemaining,
			interactionMode,
			setInteractionMode,
			audio,
			getStepNote,
			t,
		],
	)

	const handleResult = useCallback(
		(transcript: string, confidence: number) => {
			const cmd = parseCommand(transcript, confidence)

			if (cmd) {
				if (
					audio.isSpeaking &&
					cmd.action !== 'MUTE_GUIDANCE' &&
					cmd.action !== 'RESUME_GUIDANCE'
				) {
					return
				}
				executeCommand(cmd)
			} else if (confidence < 0.6) {
				setLastEvent({
					type: 'low-confidence',
					message: t('voiceNotHeard'),
					transcript,
				})
			} else {
				setLastEvent({
					type: 'unrecognized',
					message: t('voiceNotCaughtHelp'),
					transcript,
				})
			}
		},
		[executeCommand, audio.isSpeaking, t],
	)

	const clearWakeWordArm = useCallback(() => {
		if (wakeWordTimeoutRef.current) {
			clearTimeout(wakeWordTimeoutRef.current)
			wakeWordTimeoutRef.current = null
		}
		setWakeWordArmed(false)
	}, [])

	const handleContinuousResult = useCallback(
		(transcript: string, confidence: number) => {
			const match = extractWakeWordCommand(transcript, DEFAULT_WAKE_WORD)

			if (match.heardWakeWord) {
				if (!match.command) {
					setWakeWordArmed(true)
					if (wakeWordTimeoutRef.current) {
						clearTimeout(wakeWordTimeoutRef.current)
					}
					wakeWordTimeoutRef.current = setTimeout(clearWakeWordArm, 8000)
					setLastEvent({
						type: 'wake-word',
						message: t('voiceWakeWordListening', {
							wakeWord: DEFAULT_WAKE_WORD,
						}),
						transcript,
					})
					return
				}

				clearWakeWordArm()
				handleResult(match.command, confidence)
				return
			}

			if (wakeWordArmed) {
				clearWakeWordArm()
				handleResult(transcript, confidence)
			}
		},
		[clearWakeWordArm, handleResult, wakeWordArmed, t],
	)

	const networkErrorCountRef = useRef(0)

	const handleError = useCallback(
		(error: string) => {
			if (error === 'not-allowed') {
				microphonePermissionDenied = true
				getKitchenAudioCoordinator().releaseMicrophone('voice')
				setLastEvent({ type: 'error', message: t('voiceMicrophoneDenied') })
				setIsListening(false)
				setIsContinuous(false)
			} else if (error === 'network') {
				networkErrorCountRef.current++
				if (networkErrorCountRef.current === 1) {
					setLastEvent({
						type: 'error',
						message: t('voiceOfflineUnavailable'),
					})
				}
			} else {
				setLastEvent({
					type: 'error',
					message: t('voiceRecognitionError', { error }),
				})
			}
		},
		[t],
	)

	// Keep refs updated so long-lived continuous recognition uses latest callbacks
	handleErrorRef.current = handleError
	continuousResultRef.current = handleContinuousResult

	const toggleListening = useCallback(() => {
		if (!supported) return

		if (isListening) {
			recognitionRef.current?.stop()
			getKitchenAudioCoordinator().releaseMicrophone('voice')
			setIsListening(false)
			setIsContinuous(false)
			clearWakeWordArm()
			return
		}
		if (!getKitchenAudioCoordinator().acquireMicrophone('voice')) {
			setLastEvent({
				type: 'error',
				message: t('voiceMicrophoneBusy'),
			})
			return
		}

		// Create fresh recognition instance each time for push-to-talk
		// The cooking command grammar is English-only; keep capture aligned with it.
		const rec = new VoiceRecognition({
			language: 'en-US',
			continuous: false,
			onResult: handleResult,
			onError: handleError,
			onEnd: () => {
				getKitchenAudioCoordinator().releaseMicrophone('voice')
				setIsListening(false)
			},
			onListeningChange: handleListeningChange,
		})

		recognitionRef.current = rec
		if (!rec.start()) {
			getKitchenAudioCoordinator().releaseMicrophone('voice')
			setLastEvent({
				type: 'error',
				message: t('voiceRecognitionStartFailed'),
			})
		}
	}, [
		supported,
		isListening,
		handleResult,
		handleError,
		handleListeningChange,
		clearWakeWordArm,
		t,
	])

	// Continuous listening: always-on voice recognition that auto-restarts
	const startContinuous = useCallback(
		(options?: { force?: boolean }) => {
			if (!supported || isContinuous) return
			if (!options?.force && !voiceAutoStartEnabled) {
				return
			}

			if (microphonePermissionDenied && !options?.force) {
				return
			}

			if (options?.force) {
				microphonePermissionDenied = false
			}
			if (!getKitchenAudioCoordinator().acquireMicrophone('voice')) {
				setLastEvent({
					type: 'error',
					message: t('voiceMicrophoneBusy'),
				})
				return
			}

			// Stop any existing recognition
			recognitionRef.current?.stop()

			// This parser and wake-word grammar currently support English commands only.
			const rec = new VoiceRecognition({
				language: 'en-US',
				continuous: true,
				// Use refs to avoid stale closures — continuous recognition is long-lived
				onResult: (t, c) => continuousResultRef.current(t, c),
				onError: e => handleErrorRef.current(e),
				onEnd: () => {
					// Only fires when intentionally stopped (continuous auto-restarts otherwise)
					getKitchenAudioCoordinator().releaseMicrophone('voice')
					setIsListening(false)
					setIsContinuous(false)
					clearWakeWordArm()
				},
				onListeningChange: handleListeningChange,
			})

			recognitionRef.current = rec
			if (rec.start()) {
				setIsContinuous(true)
			} else {
				getKitchenAudioCoordinator().releaseMicrophone('voice')
				setLastEvent({
					type: 'error',
					message: t('voiceContinuousStartFailed'),
				})
			}
		},
		[supported, isContinuous, handleListeningChange, clearWakeWordArm, t],
	)

	const stopContinuous = useCallback(() => {
		recognitionRef.current?.stop()
		getKitchenAudioCoordinator().releaseMicrophone('voice')
		setIsContinuous(false)
		clearWakeWordArm()
	}, [clearWakeWordArm])

	// Cleanup on unmount
	useEffect(() => {
		return () => {
			recognitionRef.current?.stop()
			getKitchenAudioCoordinator().releaseMicrophone('voice')
			if (wakeWordTimeoutRef.current) {
				clearTimeout(wakeWordTimeoutRef.current)
			}
		}
	}, [])

	return {
		isSupported: supported,
		isListening,
		toggleListening,
		startContinuous,
		stopContinuous,
		isContinuous,
		wakeWordArmed,
		lastEvent,
		hasTTS,
		speak,
		isSpeaking: audio.isSpeaking,
		spokenGuidanceEnabled: audio.preferences.spokenGuidanceEnabled,
		guidanceChoiceMade: audio.guidanceChoiceMade,
		chooseSpokenGuidance: audio.chooseSpokenGuidance,
		stopSpokenGuidance: audio.stopSpokenGuidance,
		showHelp,
		setShowHelp,
	}
}
