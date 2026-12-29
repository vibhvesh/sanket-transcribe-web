# Sanket Transcribe

A standalone static web app that records or uploads audio and transcribes it through `https://stlu-001.sanketptt.com`. It has no dependencies and loads no third-party scripts, fonts, or APIs.

## Modules

| File | Purpose |
| --- | --- |
| `index.html` | Page structure and Content Security Policy |
| `styles.css` | Mobile-friendly dark styling |
| `config.js` | Server URL and size/time limits |
| `stluClient.js` | The only module that makes network requests: `GET /health` and `POST /api/transcribe` |
| `audioRecorder.js` | Microphone capture; releases the microphone when recording stops |
| `wavEncoder.js` | Converts recordings to 16 kHz, 16-bit mono WAV |
| `credentials.js` | Keeps optional sign-in details in the current tab's `sessionStorage` |
| `app.js` | UI wiring |

Uploaded files are sent unchanged. Recordings are converted to WAV before sending.

## Run locally

```sh
python3 -m http.server 8080
```

Open `http://localhost:8080`. Microphone access requires HTTPS or localhost.

## Hosting

GitHub Pages serves this app from the root of the `main` branch. The transcription server must allow cross-origin requests (CORS) from the site's origin.

## API

`POST /api/transcribe` accepts raw audio bytes with a `Content-Type` header.

- `X-Sanket-Language`: `en`, `hi`, or `gu`. Omitted for automatic detection.
- `X-Sanket-Translate: 1`: translate to English.
- `Authorization`: optional HTTP Basic authentication entered by the user.

The response contains `text`, `language`, and `segments`.
