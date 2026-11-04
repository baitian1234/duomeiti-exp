"""Deterministic model responses used only by CPU integration tests."""

import json

from videoremake.providers import JSONModelClient


class Answers(JSONModelClient):
    def generate(self, prompt, images=()):
        if '"SelectionResponse"' in prompt:
            return json.dumps(
                {
                    "selections": [
                        {
                            "sentence_ids": ["s000001", "s000002"],
                            "importance": 0.9,
                            "reason": "关键步骤",
                        }
                    ]
                }
            )
        if '"AnalysisResponse"' in prompt:
            assert len(images) == 3 and all(p.is_file() for p in images)
            return json.dumps(
                {
                    "summary": "演示方法和结果",
                    "visual_description": "测试图案",
                    "topics": ["演示"],
                    "key_frame_ids": ["clip_0001_frame_002"],
                }
            )
        return json.dumps(
            {
                "title": "测试成片",
                "scenes": [
                    {
                        "id": "scene_001",
                        "narration": "这是演示。",
                        "visual_description": "左图右文",
                        "animation_description": "淡入",
                        "asset_ids": ["clip_0001_frame_002"],
                        "primary_asset_id": "clip_0001_frame_002",
                        "source_clip_ids": ["clip_0001"],
                        "duration_s": 2,
                        "layout": "split",
                        "animation": "fade",
                        "narration_audio_id": None,
                    }
                ],
            }
        )
