## development

For the backend you have to start a mongodb instance once. You can use 
docker:

```
docker-compose up -d
```

If the database is empty you need to instruct the server to create the first user (if the user already exists the password for that user is set):
```
export ADMIN_USER=admin
export ADMIN_PASSWORD=secret
```

Install dependencies once:
```
npm --prefix server ci
npm --prefix frontend ci
```

Then start the backend and frontend together:
```
./dev.sh
```

The frontend should be available at [http://localhost:3000](http://localhost:3000).

If you prefer separate terminals, start the backend with `npm --prefix server start` and the frontend with `npm --prefix frontend start`.

To test the notification service you should also start the background worker. In yet another terminal:
```
cd server && npm run worker
```

Configuration is being read from `.env` and by environment variables. See `server/config.js` to see a list of available configuration variables.
For security reasons if you don't set the variable `SESSION_SECRET` the session secret is randomly generated.

You can use the `command` module to clear session or show migrations. Check the usage with:
```
npm --prefix server run command
```

Pass the command after `--`, e.g. `npm --prefix server run command -- show-migrations`.

### Anonymizing a copy of the database

For staging (develop.manage.dm.unipi.it) or development, a copy of the
production database can be anonymized in place:

```
npm --prefix server run command -- anonymize --confirm=<database>
```

`<database>` must be the name of the database in `MONGO_URI`; the command
refuses to run if `BASE_URL` or `SERVER_URL` point to manage.dm.unipi.it.
People get invented names and `@example.invalid` emails; phones, profile
fields, notes, fiscal codes, matricole, form answers, room label names and
upload file names are replaced; logs, sessions, tokens and notifications are
deleted. Relations between documents are kept. Users lose their passwords and
can no longer log in via UniPi OAuth2: use `ADMIN_USER`/`ADMIN_PASSWORD`.
Uploaded files in `UPLOAD_DIRECTORY` are **not** touched: do not copy them.

## Widgets gallery

The widgets have their own development server. With MongoDB and the backend
running (see above; `npm --prefix server start` from the repository root), open
another terminal and run:

```sh
cd widgets
npm ci                  # First setup, or after dependencies change
npm start
```

This opens the gallery at [http://localhost:8001](http://localhost:8001).

From the repository root, you can also use `npm --prefix widgets start`.

To build the embeddable widgets, run `npm --prefix widgets run build` from the
repository root. The generated bundle is `widgets/public/dmwidgets.js`, with a
gallery page at `widgets/public/index.html`. Use `npm start` for local previews.

Admins can also open **Widgets** in the main app's top menu at `/widgets`.
This embeds the same gallery in an iframe, preserving its department website
styles, controls, and links. Build it once with `npm --prefix widgets run build`
before opening it locally; rebuild after changing widget or gallery sources.
The separate widgets development server is not needed for the in-app gallery.

The `make server` target also packages the gallery into `server/widgets-gallery/`
for deployment. Its HTML, scripts, and styles are served through an admin-only
endpoint under `/api/v0/widgets-gallery/`. The existing public embed bundle at
`/static/dmwidgets.js` and its build remain unchanged.

## Regression tests

Run the existing Node.js regression suite from the repository root:

```sh
npm --prefix server ci
npm --prefix widgets ci
npm --prefix widgets run build
npm --prefix server test
```

Use Node.js 26, as in CI and the Docker image. The suite selects
`server/test/*.node-test.cjs` and uses Node's built-in test runner. It needs no
MongoDB instance or credentials: unit tests mock database and upstream HTTP
calls, while the client contract tests (`server/test/clientContracts.node-test.cjs`)
start an in-memory MongoDB through `mongodb-memory-server`. The MongoDB binary
is downloaded on the first run (about 70 MB, cached in `~/.cache/mongodb-binaries`).

The contract tests describe what external clients of the API rely on: the
WordPress theme, the widgets, dm-calendar, dm-monitor, dm-planimetrie, listsync
and `tools/upload-documents.js`. See `server/test/contracts/`.
The gallery tests start an isolated HTTP server on a random loopback port and
require the widgets build. Some tests also render widget sources using their
installed dependencies.

The optional MRBS PHP endpoint test is reported as skipped when
`integrations/mrbs/api.php` or the PHP CLI is unavailable.
The older Jest files (`*.test.js`) are not included in this command; some require
a dedicated test database and drop its contents during setup.

GitHub Actions runs this suite on pushes and pull requests. Docker publication
on pushes waits for the tests to pass.

## deployment

Build
```
make
node server/server.js
```

Build docker image:
```
VERSION=$( node -e "console.log(require('./package.json').version)" )
docker build . --file Dockerfile --tag harbor.cs.dm.unipi.it/dm-manager/dm-manager
docker tag harbor.cs.dm.unipi.it/dm-manager/dm-manager harbor.cs.dm.unipi.it/dm-manager/dm-manager:${VERSION}
```
 
To run the image:
```
docker-compose -f docker-compose-production.yml up
```

To push the image:
```
docker push harbor.cs.dm.unipi.it/dm-manager/dm-manager:${VERSION}
docker push harbor.cs.dm.unipi.it/dm-manager/dm-manager
```

## API consumption

Assume you have the server running:
```
export SERVER_URL="http://localhost:8000"
export API=${SERVER_URL}/api/v0
```

Then you can check the API is responding with:
```
curl ${API}
```
(you can pipe the command throught `json_pp` to pretty print the resulting json)

Create a Token from the web interface. Then try:
```
export TOKEN_SECRET="my-secret-token"

```

Assume the API server is available
and that a token `$TOKEN_SECRET` has been inserted in the database.
If you start a developmnet server as described above these condition 
are met. 

The api request path has the following form:
* `GET /api/v0/<model>?_sort=[-]<sort_key>&_limit=<n_items>&filter_key=filter_val&...` to obtain a list of objects of the specified `model` filtered with given `filter_key`s sorted by `sort_key` (descending if a `-` is prepended). 
On some supported fields you can append `__lt`, `__gt`, `__lte`, `__gte` to implement an inequality comparison filter. 
On date fields the constant `today` can be used as the value of a filter. 
Otherwise ISO timestamps are expected.
The result json object is something like:
```
{
    data: [<objects>...]
}
```
* `GET /api/v0/<model>/<object_id>` to get a single item
* `PUT /api/v0/<model>` to create e new item
* `PATCH /api/v0/<model>/<object_id>` to update
an existing item
* `DELETE /api/v0/<model>/<object_id>` to delete an existing item

# Descrizione del progetto: dm-manager

**dm-manager** è una piattaforma web per la gestione di dati e processi accademici, sviluppata in Node.js (Express/Mongoose) per il backend e React per il frontend. Il sistema è pensato per la gestione di stanze, assegnazioni, personale, eventi, visite, tesi, gruppi, istituzioni e altro, con autenticazione locale e OAuth2 (Unipi).

## Architettura

- **Backend**: Node.js, Express, Mongoose (MongoDB), sessioni, autenticazione locale e OAuth2, API RESTful.
- **Frontend**: React, React-Router, React-Bootstrap, React-Query.
- **Database**: MongoDB.
- **Deployment**: Docker, docker-compose, script di build e avvio.
- **Configurazione**: tramite file `.env` o variabili ambiente.

## Funzionalità principali

- Gestione CRUD di modelli come: Stanze, Assegnazioni, Persone, Gruppi, Utenti, Eventi, Tesi, Istituzioni, ecc.
- Sistema di ruoli e permessi granulare (admin, supervisor, manager, ecc.).
- API RESTful documentata e accessibile via `/api/v0`.
- Autenticazione tramite password o OAuth2 (Unipi).
- Frontend React con routing e pagine dedicate per ogni processo.
- Worker per notifiche e processi asincroni.
- Logging, gestione sessioni, e strumenti di amministrazione.

## Avvio e sviluppo

1. Installa le dipendenze: `npm --prefix server ci` e `npm --prefix frontend ci`
2. Avvia MongoDB (es: `docker-compose up -d`)
3. Crea l’utente admin (se necessario) impostando `ADMIN_USER` e `ADMIN_PASSWORD`
4. Avvia backend: `npm --prefix server start`
5. Avvia frontend: `npm --prefix frontend start`
6. (Opzionale) Avvia worker: `npm --prefix server run worker`

In alternativa i passi 2, 4 e 5 sono eseguiti insieme da `./dev.sh`.

## API

- CRUD su tutti i modelli tramite `/api/v0/<model>`
- Filtri, ordinamenti, ricerca full-text, filtri su date e relazioni
- Autenticazione tramite token o sessione

## Modelli principali

- **Room**: Stanze, con attributi come numero, piano, edificio, descrizione, ecc.
- **RoomAssignment**: Assegnazioni di persone alle stanze, con date di inizio/fine.
- **Person**: Persone, anagrafiche e dati di contatto.
- **Staff**: Ruoli e qualifiche del personale.
- **User**: Utenti del sistema, credenziali e ruoli.
- **Group**: Gruppi di persone.
- **Institution**: Istituzioni collegate.
- **Grant**: Progetti e finanziamenti.
- **Thesis**: Tesi gestite.
- **Visit**: Visite e ospiti.
- **EventSeminar, EventConference, EventPhdCourse**: Eventi accademici.
- **RoomLabel, ConferenceRoom**: Etichette e sale conferenze.
- **Form, Log, Token, Url, SeminarCategory**: Altri modelli di supporto.

## Sicurezza

- Gestione sessioni sicura (SESSION_SECRET)
- Ruoli e permessi per ogni endpoint
- Supporto per token API

## Deployment

- Build: `npm run build`
- Docker: `docker build .` e `docker-compose -f docker-compose-production.yml up`

---

Per dettagli su un modello o controller specifico, consultare i file nella cartella `server/models` o `server/controllers`.


## License

SPDX-License-Identifier: GPL-3.0-or-later

dm-manager is free software: you can redistribute it and/or modify it under
the terms of the GNU General Public License as published by the Free Software
Foundation, either version 3 of the License, or (at your option) any later
version.

dm-manager is distributed in the hope that it will be useful, but WITHOUT ANY
WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR
A PARTICULAR PURPOSE. See the GNU General Public License for more details.

See [LICENSE](LICENSE) for the full license text. Third-party dependencies
retain their respective licenses.
