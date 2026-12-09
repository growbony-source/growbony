# Daily sports broadcast updates

The updater first reads the full league list from TV Guide API `/v1/leagues`, then requests each league's events through `/v1/leagues/{id}/events`. It keeps events that have live channel listings and includes only broadcasts whose kind is `live`.

Each run collects from its execution time until 06:00 the next day in Pattaya time (Asia/Bangkok). No sport, league, country, or channel allow-list is active; leagues can be excluded later when requested.

## Set up once

1. Keep this file at `site-files/AUTOMATION.md` and `.github/workflows/update-sports-schedule.yml` at the repository root.
2. In GitHub repository settings, store the paid TV Guide API key as the Actions secret `TVG_KEY`. The browser never receives this key. Do not put it in a public file or in `broadcast-config.json`.
3. Store the Render private deploy hook as the Actions secret `RENDER_DEPLOY_HOOK`. The workflow calls it after it commits changed schedule data. Never put the hook URL in a public file.
4. The GitHub Actions workflow runs daily at 06:30 Pattaya time (23:30 UTC) and can also be started manually. A manual run uses its own start time and the following day's 06:00 ICT cutoff.
5. If the API request fails, the workflow exits before replacing the existing schedule. Both secrets must be configured for automatic refresh and publishing.
