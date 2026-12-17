# @panokit/editor

The Panokit hotspot editor: a local web app that places hotspots, sets start views and saves
`tour.json`. It runs on your computer and uploads nothing.

```sh
npx @panokit/editor path/to/tour-folder
```

It opens `http://127.0.0.1:5175/` in your browser. The folder holds `tour.json` and the files it
links to; if there is no `tour.json` yet, the editor starts a new tour.

## What you can do

- **Add a scene from a 360° photo.** The photo is kept in `photos/`. With _Make tiles_ on, the
  editor runs `panokit tile` and the scene uses multires tiles from `tiles/<id>/`; otherwise
  it uses the photo with a 512 × 256 preview.
- **Add a hotspot:** press _Add hotspot_, then click the panorama, or press _Add at centre_.
  **Drag** a hotspot to move it, or type its yaw and pitch.
- **Edit a hotspot:** type (info card, go to a scene, web link), label, text, image, link,
  target scene, arrival view (type it, or _Pick in target scene_) and room type for
  `panokit/availability`.
- **Set a scene's start view** from the current view, choose the first scene, and set the tour
  title and plugins (availability endpoint, booking URL, time zone, gyro, hash).
- **Preview** the tour with the real viewer and `panokit/ui`.
- **Save tour.json.** The editor runs the same checks as `panokit validate` first and writes
  nothing if they fail.

## Options

| Option      | Default | What it does               |
| ----------- | ------- | -------------------------- |
| `--port`    | 5175    | Port; `0` picks a free one |
| `--no-open` | off     | Do not open the browser    |

## Safety

The server listens on 127.0.0.1 only, refuses requests for other host names, and changes
files only for requests from its own page, which carry a token that other sites cannot read.
It serves only the tour folder and its own files.
