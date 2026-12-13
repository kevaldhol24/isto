# Google Play store listing (copy and paste)

Everything for **Main store listing** and **App content** in Play Console. Character limits are Play's. Images are in this folder; regenerate them with `node app/brand/make-store-art.cjs` after a visual change (see docs/ANDROID.md).

## App details
- **App name** (30): `Ishto: Cowrie Board Game`  *(24 chars)*
- **Short description** (80): `The cowrie-shell race game of Gujarat. Chowka Bara and Ashta Chamma on your phone.` *(80 chars)*
- **Category:** Game › Board
- **Tags (pick up to 5):** Board, Strategy, Family, Casual, Offline
- **Contact email:** hello@kditlabs.com (shown publicly)
- **Website:** https://ishto.keval-dhol08.workers.dev/
- **Privacy policy:** https://ishto.keval-dhol08.workers.dev/privacy.html

## Full description (4000)
```
Ishto is the cowrie-shell race game Gujarat has played on courtyard floors for generations, also known as Chowka Bara and Ashta Chamma. Now on your phone, made with care.

THROW THE COWRIES
Four real-feeling cowrie shells decide every move. Count the mouths facing up: 1, 2, 3 or 4, and when all four land face down it's Ashta, eight squares and another throw. The odds are those of real shells, never rigged.

RACE YOUR FOUR PIECES HOME
Start on your crossed square, go once round the outer ring, then wind the inner ring to the centre. Land on a rival to send them back to start and throw again. Crossed squares are safe for everyone. Capture once before your pieces can enter the inner ring, and bring all four home with an exact count to win.

PLAY THE COMPUTER CHARACTERS
Masi, Dadi, Chintu and Kaka each play their own way: steady, patient, racing or hunting. Pick Easy, Medium, Hard or Expert, or let Adaptive match you quietly so every game stays close. Every game is rated, so you can watch your rating climb.

PASS AND PLAY
Two to four players on one phone. Perfect for family evenings, travel, and teaching the game to the next generation.

MADE WITH CARE
• A Kutch-embroidered cloth board, Sankheda lacquered pieces and a brass thali for the shells
• Hand-tuned sound and haptics
• Works offline, no account needed
• No ads, no in-app purchases
• Your game is saved if you leave mid-way

How to play is in the menu any time. Enjoy the game!
```

## Graphics
| Asset | File | Play's spec |
|---|---|---|
| App icon | `store/icon-512.png` | 512×512 PNG, 32-bit |
| Feature graphic | `store/feature-graphic.png` | 1024×500 PNG/JPG, no alpha |
| Phone screenshots | `store/screenshots/phone-*.png` | 2–8, 1080×1920 (9:16) |

Upload the screenshots in file order: 1 board, 2 throw, 3 characters, 4 capture/rules, 5 rating, 6 home.

## App content answers
- **Privacy policy:** https://ishto.keval-dhol08.workers.dev/privacy.html
- **Ads:** No, the app does not contain ads.
- **App access:** All functionality is available without special access (no login).
- **Content rating (IARC questionnaire):** Category *Game*. Violence: none. Fear: none. Sexuality: none. Language: none. Controlled substances: none. Crude humour: none. **Gambling: no** (the shells are dice; there is no betting, real money or simulated casino). Users interact / share content: no (no online play, no chat). Shares location: no. Digital purchases: no. Expected result: **Everyone / PEGI 3 / IARC 3+**.
- **Target audience and content:** **13 and over** (13–15, 16–17, 18+). Choosing under-13 brings in the Families policy (teacher-approved rules, stricter data limits and review), which is a separate project. Appeals to children? *No, not primarily.*
- **News app:** No. **COVID-19 tracing:** No. **Government app:** No. **Financial features:** None. **Health:** None.
- **Data safety:** see below (anonymous game stats are on by default).

### Data safety form
Anonymous game stats are **on by default** (Cloudflare Worker `ishto-ops`, see the stats PR / `server/`). Players can switch them off in Settings and delete what was sent with **Delete my stats**. Answer:
- Does your app collect or share any of the required user data types? **Yes.**
- Is all user data encrypted in transit? **Yes** (HTTPS only).
- Do you provide a way for users to request that their data be deleted? **Yes**: in the app (Settings › Delete my stats). No account exists, so there is no account-deletion URL to give.
- Data types (each: **Collected**, **not shared**, **not processed ephemerally**, **optional** because users can turn it off, purpose **Analytics**):
  - **App activity › In-app interactions**: game results, difficulty, ratings before/after, game length, throws, captures.
  - **Device or other IDs**: the random install ID the app generates to group games (not the advertising ID). Google counts app-generated IDs here; declaring it is the safe answer.
  - **App info and performance**: only if crash or error reports are added later (not now).
- Sharing: **No.** Cloudflare processes data on your behalf as a service provider, which Google does not count as sharing.

If stats are ever switched off for good (no endpoint), the answer becomes "No data collected".

Update this form **before** changing what the stats send. Google checks that the form matches what the app does.
