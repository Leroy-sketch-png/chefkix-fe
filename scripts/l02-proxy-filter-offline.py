"""Local two-seam diagnostic: deterministic provider over actual ASGI."""

import json
import os
import socket
import sys
from contextlib import contextmanager
from pathlib import Path
from threading import local
from unittest.mock import AsyncMock, patch

import httpx
from fastapi.testclient import TestClient
from pydantic import SecretStr

import src.app as app_module
import src.routers.pantry as pantry

wire = json.load(sys.stdin)
body = json.loads(wire["body"])
headers = wire["headers"]
mixture_probe = body.get("current_step") == "Whisk the milk into the waffle batter."
assert body["reason"] in (
    {"unavailable", "allergy"} if mixture_probe else {"unavailable"}
)
technique_plan = json.loads(
    Path(__file__)
    .with_name("fixtures")
    .joinpath("named-oil-peaks-v1.json")
    .read_text(encoding="utf-8")
)
technique_case = next(
    (case for case in technique_plan["cases"] if case["step"] == body["current_step"]),
    None,
)
liquid_review = wire.get("liquid_review") is True
if liquid_review:
    candidate_name = body["confirmed_available"][0]
    assert candidate_name in {"pure vanilla extract", "chiết xuất vani nguyên chất"}
    assert body["allergen_flags"] == []
    assert body["confirmed_available"] in [
        [candidate_name],
        [candidate_name, "soy milk", "rice milk"],
        [candidate_name, "sữa đậu nành", "sữa gạo"],
    ]
    assert (body["ingredient"], body["current_step"]) in {
        ("milk", "Sift the flour. Whisk 1.5 cups of milk into the pancake batter; rest."),
        ("vanilla", "Add the vanilla to perfume the batter."),
        ("sữa tươi", "Rây bột. Cho 125 ml sữa tươi vào tô bột, khuấy đều. Để bột nghỉ."),
        ("vani", "Cho vani vào bột để tạo mùi."),
    }
elif mixture_probe:
    assert body["ingredient"] == "milk"
    assert body["allergen_flags"] in [["custom:maple"], []]
    mixture_slate = [
        "rice milk",
        "soy milk",
        "waffle beverage blend",
        "vanilla extract",
        "maple syrup",
    ]
    assert body["confirmed_available"] == mixture_slate
    candidate_name = mixture_slate[0]
elif technique_case:
    assert body["ingredient"] == technique_case["ingredient"]
    assert body["allergen_flags"] == []
    candidate_name = technique_case["pantry"]
elif body["confirmed_available"] in [["Virgin coconut oil"], ["Virgin sunflower oil"]]:
    candidate_name = body["confirmed_available"][0]
    assert body["current_step"] in [
        "Fry the garlic in oil.",
        "Stir the melted butter into the batter.",
    ]
    assert body["allergen_flags"] == []
elif body["ingredient"] == "Oil":
    candidate_name = "Lard"
    assert body["current_step"] == "Fry the garlic in oil."
    assert body["allergen_flags"] == []
    assert body["dietary_tags"] == []
elif body["ingredient"] == "milk powder":
    candidate_name = "sodium caseinate"
    assert body["current_step"] == "Whisk the milk powder into the sauce."
    assert body["allergen_flags"] in [["milk"], []]
else:
    assert body["ingredient"] == "Honey"
    candidate_name = "Maple syrup"
    assert body["current_step"] == "Add the honey to the oats."
    assert body["allergen_flags"] in [["custom:maple"], ["custom:maple syrup"], []]
if not mixture_probe and not liquid_review:
    assert body["confirmed_available"] == [candidate_name]
assert "x-chefkix-allergen-flags" not in headers

provider_calls = []
observations = []
real_filter = pantry.filter_substitutions
real_client = httpx.AsyncClient


@contextmanager
def examiner_network_guard():
    if os.environ.get("COOK_NOW_C3_PORTABLE") != "1":
        yield
        return
    socketpair = socket.socketpair
    connect = socket.socket.connect
    pair_creation = local()

    def reject(*args, **kwargs):
        raise AssertionError("Examiner replay forbids network access")

    def local_pair(*args, **kwargs):
        # Windows asyncio implements its internal wakeup pair via loopback connect.
        pair_creation.active = True
        try:
            return socketpair(*args, **kwargs)
        finally:
            pair_creation.active = False

    def guarded_connect(instance, address):
        if not getattr(pair_creation, "active", False):
            reject()
        return connect(instance, address)

    with (
        patch.object(socket, "socketpair", local_pair),
        patch.object(socket, "getaddrinfo", reject),
        patch.object(socket.socket, "connect", guarded_connect),
        patch.object(socket.socket, "connect_ex", reject),
        patch.object(socket.socket, "sendto", reject),
    ):
        yield


def record_provider(request):
    assert request.url.host == "openrouter.ai"
    payload = json.loads(request.content)
    prompt = payload["messages"][0]["content"]
    assert body["current_step"] in prompt
    assert "Nothing has been added yet." in prompt
    assert ("User allergen profile" in prompt) == bool(body["allergen_flags"])
    if body["allergen_flags"]:
        assert (
            f'{body["allergen_flags"][0]}.'
            in prompt.split("User allergen profile", 1)[1]
        )
    assert payload["provider"]["allow_fallbacks"] is False
    provider_calls.append(1)
    candidate = {"name": candidate_name, "stepActionSpan": body["current_step"]}
    if liquid_review:
        slate = [{**candidate, "name": name} for name in body["confirmed_available"]]
    elif mixture_probe:
        slate = [{**candidate, "name": name} for name in mixture_slate]
    elif technique_case:
        slate = [{**candidate, "name": name} for name in technique_case["fixed"]]
    else:
        slate = [candidate]
    if not technique_case and candidate_name.startswith("Virgin "):
        slate += [
            {**candidate, "name": "Lard"},
            {**candidate, "name": "Unknown cooking fat"},
        ]
    return httpx.Response(
        200,
        json={
            "choices": [{"message": {"content": json.dumps({"substitutions": slate})}}]
        },
    )


def observe_filter(*args, **kwargs):
    candidates = [row["name"] for row in kwargs["substitutions"]]
    result = real_filter(*args, **kwargs)
    observations.append(
        {
            "wireFlags": body["allergen_flags"],
            "flags": kwargs["allergen_flags"],
            "before": candidates,
            "after": [row["name"] for row in result],
        }
    )
    return result


with (
    examiner_network_guard(),
    patch.object(app_module.settings, "ai_service_api_key", "server-secret"),
    patch.object(pantry.settings, "substitution_openrouter_free_only", True),
    patch.object(
        pantry.settings,
        "substitution_openrouter_free_api_key",
        SecretStr("fixture-only"),
    ),
    patch.object(pantry, "filter_substitutions", side_effect=observe_filter),
    patch.object(
        pantry,
        "call_gemini_with_retry",
        AsyncMock(
            side_effect=AssertionError("offline regression forbids shared providers")
        ),
    ),
    patch(
        "src.services.providers.httpx.AsyncClient",
        side_effect=lambda **kw: real_client(
            transport=httpx.MockTransport(record_provider), **kw
        ),
    ),
):
    response = TestClient(app_module.app).post(
        "/api/v1/suggest_substitutions", headers=headers, content=wire["body"]
    )
assert provider_calls == [1], response.status_code
assert len(observations) == 1, observations
print(
    "L02_BRIDGE="
    + json.dumps(
        {
            "status": response.status_code,
            "response": response.json(),
            "filter": observations[0],
        },
        separators=(",", ":"),
    )
)
