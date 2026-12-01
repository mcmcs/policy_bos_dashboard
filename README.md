# policy_bos_dashboard
Dashboard for MBOS

Explore monthly demand and supply estimates from five regional Federal Reserve manufacturing surveys. Choose a snapshot to see estimates fitted to that vintage’s data. The contribution bars show how much each factor contributed to a given survey question. The October and November 2026 snapshots use preview MCMC estimates. Each district’s model details report its diagnostics.

The [live dashboard](https://mcmcs.github.io/policy_bos_dashboard/) opens on **Common**, the period with factor estimates for all five districts. Choose **Full history** for the longer record of a selected district.

To open the dashboard offline, download the whole repository and open `index.html` in a browser. Keep the `data/` folder, `dashboard.js`, and `dashboard.css` alongside it.

## Updating the dashboard

The research repository owns the dashboard source and estimation workflow in `policy_bos/regional/dashboard/`. This public repository holds the files served to readers. Keep the two checkouts side by side and run the commands below from the root of `policy_bos`.

1. For new survey data, run `regional/dashboard/.venv/bin/python regional/dashboard/update.py weekly` and review the district results. A release that changes only the interface can reuse the existing estimates.
2. Check that the public checkout is on `main`, review any local changes, and run `git -C ../policy_bos_dashboard pull --ff-only origin main`.
3. Run `python3 regional/dashboard/export_pages.py`, then `python3 regional/dashboard/export_pages.py --check`. The exporter verifies the snapshots and copies the charts and downloadable inputs their catalog references.
4. In the public checkout, stage `.nojekyll`, `index.html`, `dashboard.css`, `dashboard.js`, and `data/`. Review the staged diff. If it contains changes, commit and push to `main`.
5. GitHub Pages uses **Deploy from a branch → main → /(root)** under **Settings → Pages**. After deployment, open the URL shown there and check a snapshot, a contribution chart, and a CSV download. Use the same URL for links from other sites.

The full maintainer instructions, including environment setup and recovery after a failed data check, are in `regional/dashboard/README.md` in the research repository.
