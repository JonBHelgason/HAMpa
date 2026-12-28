# HAMpa

Íslenskt mobile-first vefforrit (PWA) fyrir hugræna atferlismeðferð (HAM) og heilsufarsyfirsýn:

- **4 dálka hugsanaskráning** (Aðstæður með `Titill`/`Lýsing` og flokkuðum merkjum, Tilfinning, Hugsun og Endurmat með hugsanavillum, 2 leiðandi spurningum og samanburði fyrir/eftir).
- **Tilfinningaval** með 3ja laga tilfinningahjóli, **Skap-mæli** (100 orð í 4 reitum), leit án broddstafa, eigin orðum og styrkmælingu (**1–10**).
- **Skrá líðan** fyrir fljótlegar skráningar yfir daginn (með möguleika á að breyta í fulla hugsanaskráningu).
- **Dagbók** (`Morgunn | Kvöld` flipar með orku, líðan, áhuga/gleði, þakklæti og sérsníðanlegum venjulista).
- **Dagatal** og **Dagsyfirlit** með lituðum hlutfallshringjum hvers dags, orku/áhuga vs. líðan og yfirferð Garmin-mælikvarða dagsins.
- **Heilsa** með SVG-gröfum (svefn/HRV/Body Battery/svefnstig vs. líðan, skref og þyngd, tímabil `7d / 30d / 90d / 1 ár / 6 ár`, áfangalínur), Beurer HealthManager Pro CSV-innflutningi, handvirkri vigtun og *Sögu minni* í Markdown.
- **Mynstur** yfir vikulegan fjölda skráninga, algengustu tilfinningar, merki, hugsanavillur og árangur endurmats.
- **Yfirlit dagsins** (morgun-/kvöldkort á forsíðu), **textaskjals-útflutningur (`.txt`)** fyrir sálfræðing/geðlækni og stuðningur við innflutning eldri `hugsanaskra` JSON-afrita.
- **Staðbundið í grunninn (IndexedDB)** með JSON-afritun/endurheimt og **valfrjálsri tvíhliða GitHub-samstillingu** við lokað einkarepo (`heilsugogn`) með Fine-grained PAT-lykli sem er aðeins geymdur á tækinu (aldrei í JSON-afritum).

## Keyra staðbundið

```bash
npm ci
npm run dev
```

Gæðaprófanir og PWA-bygging:

```bash
npm run typecheck
npm test
npm run build
```

## Birta á GitHub Pages

1. Farðu í **Settings → Pages** í GitHub-hirslunni.
2. Undir **Build and deployment → Source** skaltu velja **GitHub Actions**.
3. Þegar verkflæðið `.github/workflows/deploy.yml` hefur keyrt birtist HAMpa sjálfkrafa og hægt er að bæta því á heimaskjá í síma („Add to Home Screen“).
