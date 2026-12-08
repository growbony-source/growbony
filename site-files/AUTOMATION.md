# Daily sports broadcast updates

The site refreshes live sports listings from Thailand and the United States, including ESPN broadcasts listed in US schedules. The updater keeps only broadcasts marked `live`, resolves channel names, and writes `schedule-data.js`. The browser never receives the API key.

## Set up once

1. Create a GitHub repository and put the contents of `site-files/` at the repository's `site-files/` path. Keep `.github/workflows/update-sports-schedule.yml` at the repository root.
2. In GitHub repository settings, add an Actions secret named `TVG_KEY` with the TV Guide API key. Upcoming events and event broadcast endpoints require the provider's Live plan; the provider currently lists it at $39/month. Do not put the key in a public file or in `broadcast-config.json`.
3. The Render static site publishes `site-files/`. This service uses a public Git repository URL, so pushes do not trigger Render auto-deploys. Copy the service's private Deploy Hook from Render Settings and add it in GitHub repository Actions secrets as `RENDER_DEPLOY_HOOK`. The workflow calls that hook after it commits changed schedule data. Never put the hook URL in a public file.
4. Optionally add the venue's actual broadcast channel IDs to `allowedChannelIds` in `broadcast-config.json` to show only channels the bar receives. An empty list means all live TV listings returned for configured provider countries.
5. Populate `appsByChannel` with verified app names, keyed by channel ID or exact channel name, for example `{ "ch_example": ["Verified app name"] }`. The provider returns TV channel IDs and names; it does not guarantee an app/platform mapping for every stream. Keep app mappings verified against the bar's actual subscriptions.

The GitHub Actions workflow runs daily at 07:15 Pattaya time and can also be started manually from the Actions tab. If the API request fails, it exits before replacing the existing schedule. Both `TVG_KEY` and `RENDER_DEPLOY_HOOK` must be configured as repository Actions secrets for automatic data refresh and publishing.
