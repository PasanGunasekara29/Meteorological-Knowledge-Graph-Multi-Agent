# Meteorological-Knowledge-Graph-Multi-Agent

A task-oriented multi-agent architecture for meteorological knowledge graph integration and analysis.

## Query the LangGraph agent in VPN mode

1. Download [weather_langgraph_github_vpn.ipynb](./weather_langgraph_github_vpn.ipynb) and open it in a Jupyter kernel running on the **same computer as the browser**.
2. Set the PostgreSQL host, port, and role at the top of the cell. Connect to your university VPN when the database host requires it.
3. Run the cell and enter the PostgreSQL and OpenAI credentials when prompted. Wait for `VPN bridge ready at http://127.0.0.1:9000`.
4. Keep the kernel running and open [Weather Assistant in VPN mode](https://pasangunasekara29.github.io/Meteorological-Knowledge-Graph-Multi-Agent/?mode=vpn). Allow local-network access if the browser prompts for it.
5. Send a text question such as “Find the latest weather data for Dewulwewa in both databases and plot the temperature.”

VPN-mode chat uses a loopback-only bridge. Database and model credentials stay in the local Python processes. The bridge runs the LangGraph orchestrator, data agent and visualization agent; it exposes charts, CSVs and downloaded files for the current request via temporary local links.

This bridge supplies chat and its generated files. The separate time-series panel uses its own observations API. Text chat is supported through this bridge; image and PDF attachments require another backend.

If port 9000 is in use, stop the earlier local proxy before starting the notebook bridge. To stop the notebook bridge, interrupt or shut down the kernel. Public frontend settings remain available for a separately configured approved HTTPS API.
