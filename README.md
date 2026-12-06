# King Sports Bar website

Static site files and the daily Thailand sports broadcast schedule updater for kingsportsbar.com.

- The site is in `site-files/`.
- `site-files/scripts/update-schedule.mjs` fetches Thailand live-broadcast listings and writes `schedule-data.js`.
- GitHub Actions is scheduled for 07:15 Pattaya time. Add the TV Guide API key as the repository Actions secret `TVG_KEY` to enable updates.
- Configure hosting with `site-files` as the static publish directory.

See [site-files/AUTOMATION.md](site-files/AUTOMATION.md) for setup and known data limits.
