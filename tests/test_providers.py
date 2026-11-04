import json

import httpx
import pytest

from videoremake.config import ModelConfig
from videoremake.models import AnalysisResponse
from videoremake.providers import (
    HTTPModelClient,
    JSONModelClient,
    ModelOutputError,
    parse_json_response,
)


class ScriptedClient(JSONModelClient):
    def __init__(self, answers, retries=2):
        super().__init__(ModelConfig(retries=retries))
        self.answers = iter(answers)
        self.prompts = []

    def generate(self, prompt, images=()):
        self.prompts.append(prompt)
        return next(self.answers)


def valid_answer(ids=None):
    return json.dumps(
        {
            "summary": "方法说明",
            "visual_description": "流程图",
            "topics": ["方法"],
            "key_frame_ids": ids or ["f1"],
        }
    )


def test_json_code_fence_is_parsed_but_truncated_json_is_rejected():
    assert parse_json_response('```json\n{"ok": true}\n```') == {"ok": True}
    with pytest.raises(ModelOutputError):
        parse_json_response('{"ok":')


def test_schema_and_semantic_errors_are_repaired_with_bounded_retries():
    client = ScriptedClient(['{"summary":"missing"}', valid_answer(["invented"]), valid_answer()])

    def check(value):
        if value.key_frame_ids != ["f1"]:
            raise ValueError("unknown frame")

    result = client.request(AnalysisResponse, "Choose frame f1", validate=check)
    assert result.key_frame_ids == ["f1"]
    assert len(client.prompts) == 3 and "unknown frame" in client.prompts[-1]


def test_invalid_output_does_not_silently_turn_into_a_fake_summary():
    client = ScriptedClient(["broken", "still broken"], retries=1)
    with pytest.raises(ModelOutputError):
        client.request(AnalysisResponse, "analyze")


def test_http_adapter_calls_configured_model_and_detects_truncation():
    def handler(request):
        body = json.loads(request.content)
        assert request.url.path == "/v1/chat/completions"
        assert body["model"] == "my-qwen"
        assert body["messages"][-1]["content"][0]["text"] == "Analyze"
        return httpx.Response(
            200,
            json={"choices": [{"finish_reason": "length", "message": {"content": valid_answer()}}]},
        )

    client = HTTPModelClient(
        ModelConfig(backend="http", model="my-qwen"), transport=httpx.MockTransport(handler)
    )
    with pytest.raises(ModelOutputError, match="截断|truncat"):
        client.generate("Analyze")
