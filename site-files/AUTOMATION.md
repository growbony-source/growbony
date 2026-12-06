# Daily sports broadcast updates

The site can refresh its Pattaya schedule from TV Guide API's Thailand sports listings. The updater keeps only broadcasts marked `live`, resolves each broadcaster's channel name, and writes `schedule-data.js`. The browser never receives the API key.

## Set up once

1. Create a GitHub repository and put the contents of `site-files/` at the repository's `site-files/` path. Keep `.github/workflows/update-sports-schedule.yml` at the repository root.
2. In GitHub repository settings, add an Actions secret named `TVG_KEY` with the TV Guide API key. Upcoming events and event broadcast endpoints require the provider's Live plan; the provider currently lists it at $39/month. Do not put the key in a public file or in `broadcast-config.json`.
3. Set the Render Static Site root directory to `site-files`, publish directory to `.`, and connect it to the same repository/branch. Each schedule commit then triggers Render's automatic deploy.
4. Optionally add the venue's actual broadcast channel IDs to `allowedChannelIds` in `broadcast-config.json` to show only channels the bar receives. An empty list means all Thai live TV listings.
5. Populate `appsByChannel` with verified app names, keyed by channel ID or exact channel name, for example `{ "ch_example": ["Verified app name"] }`. The provider returns TV channel IDs and names; it does not guarantee an app/platform mapping for every stream. Keep app mappings verified against the bar's actual subscriptions.

The GitHub Actions workflow runs daily at 07:15 Pattaya time and can also be started manually from the Actions tab. If the API request fails, it exits before replacing the existing schedule. GitHub Actions and Render connections must be enabled by the site owner before these updates can run online.
