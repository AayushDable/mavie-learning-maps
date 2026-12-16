# 🧠 Mavie: Learning Maps

Type what you want to learn and grow it into an interactive mind map, with lessons, practice and an AI teacher, Professor Mavie, along the way.

![A learning map for machine learning](docs/screenshots/map.png)

## Features

- **Mind map of any subject.** Explore a topic into sub-topics, ask "What next?" and track your progress.
- **Lessons and practicals.** Written for your level, with web sources and images when search is set up.
- **Prof. Mavie.** A floating tutor for quick questions or longer chats, with image attachments and optional voice.
- **Ways to check yourself.** Tests, concept visualisations and simulated code runs.
- **Your study notes.** Save and load maps, or export an outline or notes as Markdown.
- **Themes and skins.** Light, dark and several alternative styles.
- **Accounts built in.** Admin-managed users, roles and two-step verification.

| Lessons | Quick chat |
|---|---|
| ![A lesson beside the map](docs/screenshots/lesson.png) | ![Quick chat with Prof. Mavie](docs/screenshots/quick-chat.png) |

![Dark mode](docs/screenshots/dark.png)

## Getting started

You need:

- Node.js 18 or newer
- PostgreSQL
- An API key for an OpenAI-compatible chat API ([OpenRouter](https://openrouter.ai) by default)

```bash
git clone <your repository URL> learning-map
cd learning-map
npm install
cp .env.example .env    # then fill it in
npm run create-admin
npm start
```

Open http://localhost:3000 and sign in. On first sign-in you choose a new password and set up an authenticator app.

## Configuration

These go in `.env`:

| Setting | Needed | What it does |
|---|---|---|
| `LLM_API_KEY`, `LLM_MODEL` | Yes | The model that writes lessons and chats |
| `DATABASE_URL` | Yes | PostgreSQL connection |
| `APP_SECRET` | In production | Encrypts two-step verification secrets |
| `LLM_BASE_URL` | No | Use a different OpenAI-compatible provider |
| `EXA_API_KEY` | No | Web sources and images in lessons |
| `TTS_MODEL` | No | Read lessons and answers aloud |

See `.env.example` for the rest, and [AUTH.md](AUTH.md) for accounts, roles and security.

Maps are saved in your browser, so use **Menu → Save map** to back one up or move it to another device.

## Development

```bash
npm test               # run the tests
npm run build:mavie    # rebuild the mascot after editing mavie_v5.svg
```

## License

Required Notice: Copyright (c) 2026 <Your Name>

This project is licensed under the [PolyForm Noncommercial 1.0.0](LICENSE). 

You may use, change and share this project for noncommercial purposes. Commercial use needs permission from the author.

The full terms of that license apply and are published at:

https://polyformproject.org/licenses/noncommercial/1.0.0

SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0