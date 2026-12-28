# Glimmer

Project homepage for **Glimmer**, a framework for generative augmented reality
from the Glimmer Team, Ant Group.

Website: <https://glimmer-antgroup.github.io/Glimmer/>

## Local preview

This is a static website with no build step or package installation required.

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Open <http://127.0.0.1:8000/>.

## Files

- `index.html`: homepage and embedded video comparison data.
- `homepage/index.html`: compatibility redirect from the original entry point.
- `Glimmer.pdf`: the research paper linked from the homepage.
- `assets/`: styles, scripts, fonts, poster images, and branding.
- `media/`: product demonstrations and model comparison videos.
- `.nojekyll`: serve the static files directly on GitHub Pages.

## GitHub Pages

Repository: `glimmer-antgroup/Glimmer`.

In **Settings → Pages**, use **Deploy from a branch**, select **main** and
**/(root)**, and save. Future pushes to `main` publish the updated site.

Keep asset URLs relative so the site works under the `/Glimmer/` project path.
Update `index.html` when changing the page or its comparison data.
