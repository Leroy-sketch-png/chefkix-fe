/**
 * CommandParser — Maps voice transcript → cooking actions.
 *
 * Uses keyword matching with confidence threshold.
 * Spec: vision_and_spec/22-voice-mode.txt §2
 */

export type VoiceAction =
	| 'NEXT_STEP'
	| 'PREV_STEP'
	| 'START_TIMER'
	| 'STOP_TIMER'
	| 'READ_STEP'
	| 'TIME_LEFT'
	| 'COMPLETE_STEP'
	| 'SHOW_HELP'
	| 'TOGGLE_MESSY_HANDS'
	| 'MUTE_GUIDANCE'
	| 'RESUME_GUIDANCE'

interface CommandDef {
	keywords: string[]
	action: VoiceAction
	label: string
	icon: string
}

/** Order matters — longer/more specific phrases first to avoid false matches */
export const COMMANDS: CommandDef[] = [
	{
		keywords: ['chefkix quiet', 'stop talking', 'mute chefkix', 'be quiet'],
		action: 'MUTE_GUIDANCE',
		label: 'Quiet ChefKix',
		icon: '🔇',
	},
	{
		keywords: ['resume guidance', 'start talking', 'unmute chefkix'],
		action: 'RESUME_GUIDANCE',
		label: 'Resume Guidance',
		icon: '🔊',
	},
	{
		keywords: ['next step', 'next', 'forward', 'continue'],
		action: 'NEXT_STEP',
		label: 'Next Step',
		icon: '➡️',
	},
	{
		keywords: ['previous step', 'previous', 'go back', 'back'],
		action: 'PREV_STEP',
		label: 'Previous Step',
		icon: '⬅️',
	},
	{
		keywords: ['start timer', 'set timer', 'timer start'],
		action: 'START_TIMER',
		label: 'Start Timer',
		icon: '⏱️',
	},
	{
		keywords: ['stop timer', 'cancel timer', 'pause timer', 'pause'],
		action: 'STOP_TIMER',
		label: 'Stop Timer',
		icon: '⏹️',
	},
	{
		keywords: ['read step', 'read', "what's the step", 'repeat'],
		action: 'READ_STEP',
		label: 'Read Step',
		icon: '🔊',
	},
	{
		keywords: ['how long left', 'time left', 'remaining', 'how long'],
		action: 'TIME_LEFT',
		label: 'Time Left',
		icon: '⏰',
	},
	{
		keywords: ['done', 'complete', 'finished', 'mark done'],
		action: 'COMPLETE_STEP',
		label: 'Complete Step',
		icon: '✅',
	},
	{
		keywords: ['help', 'commands', 'what can i say'],
		action: 'SHOW_HELP',
		label: 'Show Help',
		icon: '❓',
	},
	{
		keywords: [
			'messy hands',
			'dirty hands',
			'hands busy',
			'hands full',
			'clean hands',
			'hands free',
		],
		action: 'TOGGLE_MESSY_HANDS',
		label: 'Toggle Messy Hands',
		icon: '🙌',
	},
]

export const CONFIDENCE_THRESHOLD = 0.6

const VIETNAMESE_COMMAND_PHRASES: Partial<Record<VoiceAction, string[]>> = {
	NEXT_STEP: [
		'bước tiếp theo',
		'sang bước tiếp theo',
		'chuyển sang bước tiếp theo',
	],
	PREV_STEP: ['bước trước', 'quay lại bước trước', 'trở lại bước trước'],
	READ_STEP: ['đọc lại bước', 'đọc lại hướng dẫn', 'nhắc lại hướng dẫn'],
	START_TIMER: ['bắt đầu hẹn giờ', 'bắt đầu đếm giờ'],
	STOP_TIMER: ['dừng hẹn giờ', 'hủy hẹn giờ'],
	COMPLETE_STEP: ['hoàn thành bước', 'xong bước này', 'đánh dấu bước đã xong'],
}

function normalizeVietnameseCommand(value: string): string {
	return value
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.toLocaleLowerCase()
}

export interface ParsedCommand {
	action: VoiceAction
	label: string
	icon: string
	transcript: string
	confidence: number
}

/**
 * Parse a voice transcript into a command action.
 * Returns null if no command matched or confidence is too low.
 */
export function parseCommand(
	transcript: string,
	confidence: number,
	locale: string = 'en',
): ParsedCommand | null {
	if (confidence < CONFIDENCE_THRESHOLD) return null

	const lower = transcript.toLowerCase().trim()
	if (locale === 'vi') {
		const normalized = normalizeVietnameseCommand(transcript)
		const vietnameseMatch = Object.entries(VIETNAMESE_COMMAND_PHRASES).find(
			([, phrases]) =>
				phrases?.some(
					phrase => normalizeVietnameseCommand(phrase) === normalized,
				),
		)
		const englishMatch = COMMANDS.find(cmd =>
			cmd.keywords.some(
				keyword => normalizeVietnameseCommand(keyword) === normalized,
			),
		)
		const action = (vietnameseMatch?.[0] ?? englishMatch?.action) as
			| VoiceAction
			| undefined
		if (!action) return null
		const command = COMMANDS.find(cmd => cmd.action === action)
		if (!command) return null
		return {
			action,
			label: command.label,
			icon: command.icon,
			transcript: normalized,
			confidence,
		}
	}

	// A status announcement or negated sentence must not be treated as a command.
	const commandText = lower
		.replace(/[.!?]+$/u, '')
		.trim()
		.replace(/\s+please$/u, '')
	for (const cmd of COMMANDS) {
		if (cmd.keywords.some(k => commandText === k)) {
			return {
				action: cmd.action,
				label: cmd.label,
				icon: cmd.icon,
				transcript: lower,
				confidence,
			}
		}
	}

	return null
}
