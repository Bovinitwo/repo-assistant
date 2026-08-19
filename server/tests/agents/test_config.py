import tempfile
import unittest
from pathlib import Path

import yaml

from app.agents.config import (
    AgentConfig,
    get_default_agent_id,
    load_agents,
    save_agents,
    set_default_agent,
)


class DefaultAgentConfigTest(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.path = Path(self.temp_dir.name) / "agents.yaml"
        self.agents = {
            "claude": AgentConfig("claude", "Claude Code", "claude {task}", "claude"),
            "codex": AgentConfig("codex", "Codex", "codex {task}", "codex"),
        }
        save_agents(self.agents, self.path)

    def tearDown(self) -> None:
        load_agents.cache_clear()
        self.temp_dir.cleanup()

    def test_falls_back_to_first_agent_when_default_is_absent(self) -> None:
        self.assertEqual(get_default_agent_id(self.path), "claude")

    def test_persists_selected_default_agent(self) -> None:
        selected = set_default_agent("codex", self.path)

        self.assertEqual(selected, "codex")
        self.assertEqual(get_default_agent_id(self.path), "codex")
        self.assertEqual(yaml.safe_load(self.path.read_text())["default_agent_id"], "codex")

    def test_rejects_unknown_default_agent(self) -> None:
        with self.assertRaises(KeyError):
            set_default_agent("missing", self.path)

    def test_saving_commands_preserves_default_agent(self) -> None:
        set_default_agent("codex", self.path)

        save_agents(self.agents, self.path)

        self.assertEqual(get_default_agent_id(self.path), "codex")


if __name__ == "__main__":
    unittest.main()
