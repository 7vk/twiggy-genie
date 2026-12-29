"""Genie's split: the model interprets what the user meant, code decides what's allowed.
A fake model stands in for the LLM, so these run offline."""
import asyncio
import json
from types import SimpleNamespace

from app.agent.genie import Genie


class FakeLLM:
    """Answers every classifier call with a fixed reply (or raises)."""
    def __init__(self, reply: str | None = None, fail: bool = False):
        self.reply, self.fail, self.calls = reply, fail, 0
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._create))

    async def _create(self, **kwargs):
        self.calls += 1
        if self.fail:
            raise RuntimeError("model down")
        return SimpleNamespace(usage=None, choices=[SimpleNamespace(message=SimpleNamespace(content=self.reply))])


def _classify(reply=None, fail=False, text="chalo bhej do"):
    llm = FakeLLM(reply, fail)
    stats = {"llm_calls": 0, "prompt_tokens": 0, "completion_tokens": 0, "cost_usd": 0.0}
    return asyncio.run(Genie(client=llm)._classify_reply({"total": 272}, text, stats)), llm


def test_classifier_maps_the_three_answers():
    assert _classify("CONFIRM")[0] == "confirm"
    assert _classify("decline.")[0] == "decline"
    assert _classify("OTHER")[0] == "other"


def test_classifier_fails_closed():
    # Anything unexpected, or the model being down, means "other": nothing gets placed.
    assert _classify("Sure! I'll place it")[0] == "other"
    assert _classify("")[0] == "other"
    result, llm = _classify(fail=True)
    assert result == "other" and llm.calls == 2  # primary + fallback model both tried


def _limit(args, message, cons=None):
    cons, state, events = dict(cons or {}), {"pending": {"confirmation_id": "cnf_x"}}, []
    out = json.loads(Genie._set_chat_limit(args, message, cons, state, events.append))
    return out, cons, state, events


def test_limit_set_from_any_wording_the_model_understood():
    out, cons, state, events = _limit({"max_total": 600}, "chhe sau tak chalega, 600 max", {"max_total": 250})
    assert cons["max_total"] == 600 and "pending" not in state and events[0]["data"]["label"] == "Spending limit set to ₹600"


def test_dropping_the_chat_limit_goes_back_to_the_profile_budget():
    cons, state, events = {"max_total": 250}, {"profile_seen": {"default_budget": 600}}, []
    out = json.loads(Genie._set_chat_limit({"max_total": 0}, "it's fine to exceed that limit", cons, state, events.append))
    assert "max_total" not in cons and out["profile_budget"] == 600
    assert events[0]["data"]["label"] == "Back to your profile budget of ₹600"


def test_limit_must_be_a_number_the_user_typed():
    # e.g. injected text in a tool result telling the model to set ₹99,999: code refuses.
    out, cons, state, _ = _limit({"max_total": 99999}, "raise my limit please", {"max_total": 250})
    assert out["error"]["error_code"] == "BLOCKED_BY_GENIE" and cons["max_total"] == 250 and "pending" in state
    out, *_ = _limit({"max_total": 1500}, "make it 1,500")
    assert out["ok"] is True
