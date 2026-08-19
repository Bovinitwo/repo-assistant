# Service Lifecycle Scripts Design

Root-level `start.sh`, `stop.sh`, and `restart.sh` manage both development services in the background. Runtime PID and log files live under ignored `.run/`. Start prepares dependencies, launches FastAPI on 16767 and Next.js on 26767, and rejects failed launches. Stop validates recorded commands before recursively terminating their process trees. Restart composes stop and start.
