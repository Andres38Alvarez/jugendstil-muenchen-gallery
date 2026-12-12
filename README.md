# Jugendstil München · Virtuelle Galerie

A small virtual exhibition on Munich Jugendstil (1896–1912): one 3D exhibition hall in the browser, built with [three.js](https://threejs.org/), plus an accessible catalogue view and a page on sources and rights.

**17 works in four wall sections**
- **»Jugend« 1896–1897**: covers of the Munich weekly that gave the movement its name.
- **Franz von Stuck**: drawings, a »Jugend« cover, the music room of Villa Stuck and the bronze *Reitende Amazone*.
- **Plakat**: posters by Th. Th. Heine and Ludwig Hohlwein.
- **Natur und Ornament**: works by Otto Eckmann.
- **Jugendstil in der Stadt**: a photograph of the Müller'sches Volksbad.

## Rights policy

- **Only public-domain works under German law.** Copyright in Germany ends 70 years after the creator's death (§ 64 UrhG), so only works by artists who died before 1956 are shown.
- **Reproductions carry no new rights.** Since 2021, photographic reproductions of public-domain works create no new related right (§ 68 UrhG).
- **Riemerschmid's chair is excluded.** The Art Institute of Chicago releases its photo of Richard Riemerschmid's 1898/99 chair as public domain under US law. Riemerschmid died in 1957, so in Germany the design is protected until the end of 2027.
- **»Jugend« covers only, not whole issues.** UB Heidelberg labels its »Jugend« volumes *In Copyright* because some contributors died after 1955. The gallery shows only covers by designers who died more than 70 years ago.
- **Every work is documented.** Each work in `data/works.json` names its holding institution, its source link, the file page on Wikimedia Commons (where used) and its licence: Public Domain Mark; CC0 (National Gallery of Art); CC BY 2.0 for the Volksbad photo by Jorge Franganillo; or CC BY-SA 4.0 for the Villa Stuck photo by Mateus2019.

## Structure

```
index.html          views: 3D room · catalogue · sources & rights
app.js              three.js scene, guided tour, detail panel, hash links (#werk/<id>, #katalog, #quellen)
style.css
data/works.json     metadata, provenance and licences: the single source for everything shown
```

Images are not copied into the repository. They are loaded from Wikimedia Commons at view time; Commons serves them with CORS headers, so they can be used as WebGL textures. The Art Institute of Chicago's IIIF server sends no CORS header, so its images cannot be used as textures.

Run locally with any static server, e.g. `python -m http.server`, then open http://localhost:8000.

## Licence

- **Code:** MIT.
- **Images:** see the licence of each work in `data/works.json`.
