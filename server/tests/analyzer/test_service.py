import json
import unittest

from app.analyzer.service import _extract_analysis_json


def tagged(value: dict) -> str:
    return f"<ANALYSIS>{json.dumps(value)}</ANALYSIS>"


REAL_OVERVIEW = {
    "pitch": "A real repository architecture summary.",
    "core_narrative": "A request enters the API and is persisted after processing.",
    "mental_model": [
        "Events are the source of truth.",
        "Sessions coordinate agent work.",
        "Services isolate infrastructure concerns.",
    ],
    "reading_order": [
        "Start with the application entry point.",
        "Read the API routes.",
        "Follow the analyzer service.",
        "Inspect agent sessions.",
        "Finish with persistence models.",
    ],
    "one_gotcha": ["Sessions are ephemeral but events are durable."],
}


class ExtractAnalysisJsonTest(unittest.TestCase):
    def test_selects_real_result_after_echoed_prompt_example(self) -> None:
        placeholder = {
            "overview": {
                "pitch": "...",
                "core_narrative": "...",
                "mental_model": ["..."],
                "reading_order": ["Start with ... (why)"],
                "one_gotcha": ["..."],
            }
        }
        real = {"overview": REAL_OVERVIEW}

        result = _extract_analysis_json(
            f"submitted prompt\n{tagged(placeholder)}\nassistant\n{tagged(real)}",
            sections=["overview"],
        )

        self.assertEqual(result, real)

    def test_rejects_placeholder_only_result(self) -> None:
        placeholder = {"concepts": [{"name": "...", "purpose": "..."}]}

        result = _extract_analysis_json(tagged(placeholder), sections=["concepts"])

        self.assertIsNone(result)

    def test_accepts_valid_single_tagged_block(self) -> None:
        real = {"overview": REAL_OVERVIEW}

        result = _extract_analysis_json(tagged(real), sections=["overview"])

        self.assertEqual(result, real)

    def test_partial_analysis_validates_only_requested_sections(self) -> None:
        real = {
            "concepts": [
                {"name": f"Concept{index}", "purpose": "Tracks part of a run."}
                for index in range(5)
            ]
        }

        result = _extract_analysis_json(tagged(real), sections=["concepts"])

        self.assertEqual(result, real)


if __name__ == "__main__":
    unittest.main()
