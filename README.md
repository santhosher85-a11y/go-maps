# Go — Maps + Waze

**Concept developed by SanthoshP.**

Type one destination. Google satellite draws the whole route above; Waze live traffic sits close in below.
Installs on Android as a real app. No accounts, no server, no third-party code.

---

## 1. Put it online (once, ~5 minutes)

The phone can only "install" an app from an **https** address, so the folder needs a home.
GitHub Pages is free and takes five minutes.

1. Create a free account at <https://github.com> if you don't have one.
2. Click **+** (top right) → **New repository**. Name it `go-maps`. Set it **Public**. Click **Create repository**.
3. On the new empty repo page click **uploading an existing file**. (If you ticked *Add a README* when creating
   the repo, use **Add file** → **Upload files** instead.)
4. Unzip this package, then upload **every file inside it**. There are no sub-folders — on a phone you can tap
   *choose your files* and select them all in one go. All files must sit at the top level of the repo.
5. Click **Commit changes**.
6. Go to **Settings** → **Pages** (left menu). Under *Build and deployment* → *Source* pick **Deploy from a branch**,
   branch **main**, folder **/ (root)**. Click **Save**.
7. Wait about a minute, then reload that Settings → Pages screen. It shows your address:

   ```
   https://<your-username>.github.io/go-maps/
   ```

## 2. Install it on the phone

1. Open that address in **Chrome on Android**.
2. Menu **⋮** → **Install app** (older Chrome says *Add to Home screen* → *Install*).
3. It appears in the app drawer with its own icon and opens full-screen, no browser bars.

If **Install app** doesn't appear, the page is not being served over https, or the address is missing the
trailing `/`. Both are fixed by re-checking step 1.6.

## 3. Set it up the way you like

Open **☰**, set your zoom limits, layer, and the two GO options, then **Apply**.
The app remembers everything on the phone by itself. **Copy my setup link** also gives you a link that
carries the same settings — handy for a second phone.

---

## What it actually does

| Pane | Shows | Locked to |
|---|---|---|
| **Google** (top) | Satellite / Earth view. After GO, the **full route** from your start to the destination, auto-fitted. | The trip |
| **Waze** (bottom) | Waze **live traffic** with a pin, zoomed in close. Tap its label to cycle **on me → on destination → midway**. | The trip |

**One honest limitation.** Waze's official embeddable map accepts only a centre point, a zoom (3–17) and a pin.
It has no route parameter — nobody can embed a Waze route inside another page. So the route line comes from the
Google pane, and Waze's own routing with voice comes from the **▶ Waze app** button, which opens the installed
Waze app already navigating to the same destination. **Waze route in browser ↗** opens Waze's Live Map
directions page in a new tab with your start and destination filled in.

For real driving, the best setup is still two screens: Waze on the phone, Google Maps on the car's Android Auto
display — or Android split screen with battery optimisation turned off for both apps.

---

## Security — what was done, and what to actually worry about

**Built in:**

- **No third-party code at all.** No frameworks, no CDN, no analytics, no ad SDK, no fonts from elsewhere.
  Nothing can be swapped out from under you, because there is nothing external to swap.
- **Strict Content-Security-Policy** in `index.html`. The browser is told to allow scripts and styles only from
  this app's own address, frames only from `maps.google.com`, `www.google.com` and `embed.waze.com`, and network
  calls only to `nominatim.openstreetmap.org`. Anything injected anywhere else simply will not run.
- **Locked frames.** Both maps load with `sandbox` and `allow=""`: they cannot read the app around them, cannot
  navigate your window somewhere else, and cannot request your GPS, camera, microphone or notifications.
  (Toggle in ☰ if a pane ever refuses to load.)
- **`noopener noreferrer`** on every outgoing link, so a page you open can't reach back into the app.
- **Clickjacking guard.** If the app ever finds itself loaded inside someone else's frame it blanks itself and
  breaks out. (`frame-ancestors` would be the cleaner fix, but that needs a real HTTP header, which GitHub Pages
  cannot set — the script check covers the same ground.)
- **Input is treated as untrusted.** Values coming from the link and from search results are validated, length-capped
  and written as text, never as HTML.
- **The service worker only caches this app's own files.** Map tiles and lookups pass straight through — nothing
  from Google, Waze or OpenStreetMap is stored on the phone by this app.
- **No accounts, no login, no database, no backend of mine.** There is no server holding your data, because there
  is no server.

**What genuinely deserves care:**

1. **Your GitHub repo is now the app.** Anyone who gets into that account can change what your phone runs.
   Put a strong unique password on it and turn on two-factor authentication. That is the single most useful thing
   you can do here.
2. **The setup link contains coordinates.** They sit after the `#`, which browsers never send to any web server —
   but don't post that link publicly.
3. **A Google Maps API key, if you add one, is visible** in the page like every browser-side key. Restrict it in
   Google Cloud Console to your `github.io` address and to the Maps Embed API only, or just leave the key blank.
4. **The place name you type is sent to OpenStreetMap** to convert it into coordinates. That is the only outbound
   data. Type `lat,lon` directly and even that request never happens.
5. **Your GPS never leaves the phone.** It is used to centre the maps and nothing else. Android will ask for the
   permission; you can revoke it any time in Settings → Apps → Go Maps → Permissions.
6. **Erase saved settings** in ☰ clears everything the app kept on the device.

The realistic threat model for a page like this is not "hackers breaking in" — there is nothing to break into and
nothing stored worth taking. It is *someone changing the copy you install*. Guard the account that hosts it and
you have covered the real risk.

---

## Files

```
index.html            markup + Content-Security-Policy
app.css               styles
app.js                all the logic (no dependencies)
manifest.webmanifest  makes it installable
sw.js                 offline cache for this app's own files only
icon-*.png            app icons
.nojekyll             tells GitHub Pages to serve files as-is
```

Updating: change a file, upload it again, and bump `CACHE = "go-maps-v1"` in `sw.js` to `v2` so phones pick it up.

---

*Go — Maps + Waze · concept developed by **SanthoshP**.*

