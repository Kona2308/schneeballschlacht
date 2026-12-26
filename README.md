# Schneeballschlacht

3D-Mehrspielerspiel für den Browser. Läuft komplett auf Cloudflare (Workers, Durable Objects, SQLite).

    npm install
    npm run dev          # lokal auf http://localhost:8787
    npm test             # Spielregeln und Bots
    npm run test:online  # Mehrspieler und Speicherung (npm run dev muss laufen)
    npx wrangler login   # einmalig
    npm run deploy       # veröffentlichen

- `shared/game.js`: Karte, Bewegung, Wurfphysik (Server und Browser)
- `server/match.js`: Spielablauf, Treffer, Bots
- `server/index.js`: Räume, Profile und Bestenliste in SQLite
- `client/`: 3D-Grafik, Ton, Menüs, Steuerung

Gespeichert werden Name, Aussehen, XP, Treffer, Würfe, K.o., Siege und Runden. Das Profil hängt am Browser; ein Konto gibt es nicht.
Ungenutzte Räume löschen sich nach sieben Tagen.
