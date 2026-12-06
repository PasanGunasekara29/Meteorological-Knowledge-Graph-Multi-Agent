# Mete∞pera Lite

[Mete∞pera Lite](https://pasangunasekara29.github.io/Meteorological-Knowledge-Graph-Multi-Agent/?mode=vpn) is a task-oriented multi-agent framework for integrating, querying, and visualizing meteorological knowledge graphs and weather data. Its web interface lets you ask weather questions, view charts, and download available data files.

## Framework

- **Orchestrator** routes each request to the data agent, the visualization agent, or both.
- **Data agent** looks up locations and weather observations, finds satellite and radar records, and exports or downloads available files.
- **Visualization agent** creates time-series charts and location plots, previews supported satellite and radar images, and generates location-specific Copernicus ERA Explorer links.

- **Validation agent** reviews chat answers and their proposed figures or downloads against the available evidence before release. It checks location, units, timestamps, product type, uncertainty, privacy, and unsupported hazard or official-warning claims.

LangGraph coordinates the agents. The Model Context Protocol (MCP) provides their tools for data access and visualization.

## Weather outcome validation

The validator can approve an answer, request one revision and recheck it, or withhold an unsupported answer. It reviews bounded tool evidence and artifact metadata. It cannot independently verify the underlying measurements, radar pixels, or provider accuracy. Direct historical panel queries remain separate from chat validation.

The checks for hazard communication are informed by the [WMO guidelines on multi-hazard impact-based forecast and warning services](https://etrp.wmo.int/pluginfile.php/16270/mod_resource/content/0/wmo_1150_en.pdf). This is a review step for assistant outputs, not an official warning service.

## Run Mete∞pera Lite in VPN mode

1. Download [weather_langgraph_github_vpn.ipynb](./weather_langgraph_github_vpn.ipynb) and open it in a Jupyter kernel running on the **same computer as the browser**.
2. Set the PostgreSQL host, port, and role at the top of the cell. Connect to your university VPN when the database host requires it.
3. Run the cell and enter the PostgreSQL and OpenAI credentials when prompted. Wait for `VPN bridge ready at http://127.0.0.1:9000`.
4. Keep the kernel running and open [Mete∞pera Lite in VPN mode](https://pasangunasekara29.github.io/Meteorological-Knowledge-Graph-Multi-Agent/?mode=vpn). Allow local-network access if the browser prompts for it.
5. Send a text question such as “Find the latest weather data for Dewulwewa in both databases and plot the temperature.”

VPN-mode chat uses a loopback-only bridge. Database and model credentials stay in the local Python processes. The bridge runs the LangGraph orchestrator, data agent and visualization agent; it exposes charts, CSVs and downloaded files for the current request via temporary local links.

In VPN mode, the Historical graph reads PostgreSQL through the bridge. Select a location, variable, and time range. The bridge checks for processed observations and falls back to the incoming records automatically. The bridge serves up to 10,000 recent observations for the selected range and excludes forecast records. Use **Show in graph** on a generated chart or image to display it beside chat. Text chat is supported; attachments require another backend.

If port 9000 is in use, stop the earlier local proxy before starting the notebook bridge. To stop the notebook bridge, interrupt or shut down the kernel. Public frontend settings remain available for a separately configured approved HTTPS API.

### Knowledge graph and ontology views

Open **LOD View** and choose **Knowledge**, **Ontology**, or **Observations**. The notebook bridge now serves those views from the configured SPARQL query endpoint. The default is `http://127.0.0.1:3030/Meteo_Ontology/query` on the Jupyter host. If the dataset has a different name or host, set `METEO_KG_QUERY_URL` before running the bridge. For an authenticated graph server, configure `METEO_KG_USER` and `METEO_KG_PASSWORD` in the kernel environment.

The panel sends a view name. The local bridge runs a bounded read-only query and returns the graph triples. The current deployed page is compatible with this notebook through its original query format.

### If chat says “Failed to fetch”

Open [the loopback health check](http://127.0.0.1:9000/api/health) in the same browser you use for GitHub Pages. The notebook bridge returns `{"status":"ok","service":"weather-langgraph"}`. If the page cannot open, the browser cannot reach the local bridge. Make sure the running notebook has printed “VPN bridge ready” and that port 9000 belongs to that bridge.

If Jupyter runs on a different machine, browser loopback still points to your computer. With authorized SSH access, run this on your computer and keep it running while you use the page:

```bash
ssh -N -L 127.0.0.1:9000:127.0.0.1:9000 USER@JUPYTER_HOST
```

Alternatively, if your deployer has provided an approved HTTPS backend, enter its base URL in **Connection settings**, select **Test connection**, then **Save connection**. The backend must accept the GitHub Pages origin and provide the health and chat endpoints. The VPN-mode address is stored separately from the public-mode address.

If direct health works but the connection test fails, check the GitHub Pages site's local-network permission in your browser. For an HTTPS backend, check the certificate and cross-origin settings.

### Quick questions and error references

Say “Hi” for an introduction, or “I need to know the weather” for help choosing current conditions, a forecast, or past weather. These introductory replies work even when the bridge is unreachable. Try “Dewulwewa weather” for the latest verified recorded temperature available in each source. These quick requests can run without a model call. Dated observations are shown with their units and observation time. For forecasts, plots, satellite and radar imagery, or downloads, the full agent workflow and independent validation still run.

If the workflow fails, look for the reference from the chat message in the running notebook’s output. The notebook logs the error locally with known credentials removed.

Ask “Which cities do you cover?” to see named places with actual numerical weather records. The tool checks both data sources, lists up to 30 names, and marks incomplete results when it cannot check all coverage. You can reply with a place name to request its latest verified recorded temperature.

When a request is ambiguous, the assistant reuses your thread context and asks a short follow-up only if a missing detail prevents a useful answer. The reviewer accepts correctly qualified partial results and general weather explanations. It still checks unsupported measurements and hazard claims.

Download the notebook file itself from GitHub rather than copying its cell through a formatted message. The public-answer formatter uses literal replacements and keeps technical diagnostics in the notebook.

### Chat threads and memory

Select **New chat** to start a separate conversation. Select a conversation in the **Chats** sidebar to reopen it. Drag the blue rail to the right if the sidebar is closed. The first question supplies its title. Chats and the selected thread are saved in this browser for the current backend and mode.

VPN chat sends up to 12 recent user and assistant messages from the selected thread with each request. Recent context lets the agent interpret follow-ups such as “plot that for last month.” Thread history lives in the browser, so it does not synchronize to another browser or survive clearing this site's stored data. Chart and download URLs retain their original expiry even when a conversation is saved.

### Chat layout and answers

Drag the blue rail on the edge of the **Chats** sidebar to resize it. Slide the rail all the way left to close it, or drag it right to reopen it. With the rail focused, press Home to close and Right Arrow to reopen. The browser remembers the layout and conversation history. To erase a conversation from this browser, select it, choose **Delete selected chat**, and confirm. The app opens the most recently updated remaining chat or creates an empty chat if the list is empty.

Chat answers are prepared for weather readers. The bridge formats public replies and filters known private identifiers before sending text to the browser. Generated weather files are delivered through the existing file controls.

### Per-chat Metrics

Open **Metrics** beside **Chat** to see this thread’s token totals and per-agent usage. Expand a request for the orchestrator’s route, review outcomes, and the call timeline with input, output, total, cached and reasoning tokens when reported. Requests without provider usage show a dash. Histories and metrics are stored in this browser for the selected chat.

If **LOD View** is empty, check the local bridge health status. Without an explicit `METEO_KG_QUERY_URL`, the bridge tries the local Fuseki dataset catalog and falls back to common dataset names. It tests read-only query endpoints and can render supported classes or knowledge relationships from the default graph when the expected named graph is empty.

### Search records and visualize a selection

Ask for **all records** for a place, a period, or both. For an area, give its administrative name or a bounding box in south, west, north, east order. Bounding boxes match stored points. A full result is delivered as CSV files separated by dataset and source; short chat previews have a row limit. Tables that lack the fields for a requested filter, or exports that fail, are reported separately.

The independent visualization agent can build a time series, monthly sample cycle, or area-point plot using the same selection. These interactive views are inspired by ERA Explorer. Monthly sample averages are labelled with the selected period and are not official climate normals.

Date ranges use an exclusive end. Specify observation time, forecast valid time, forecast run time, or recorded time when it matters. Dates and clock times entered without an offset are interpreted in Sri Lanka time.

Example: “Export all Dewulwewa observations from September 1 through September 30, 2026, and plot air temperature.”

Ordinary general-knowledge questions go to the general answer route and use no weather lookup. Questions about particular places, observations, forecasts, charts or downloads keep their weather-data workflow. An explicit request like “All Dewulwewa temperature records” lists recorded readings and provides the complete CSV for sources that export successfully.

Requests to list or export records use a structured query plan inferred from the active chat. A follow-up such as “all records” can reuse the previously requested place and variable. The assistant lists returned rows and offers full matching CSVs without requiring a date range when none was requested. It requests clarification when a missing detail prevents a meaningful lookup.
