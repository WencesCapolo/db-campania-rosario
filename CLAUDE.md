# Base de Datos — Campaña del Rosario

## 1. Project overview

A web-based digital inventory for the Campaña del Rosario. It replaces unorganised spreadsheets by tracking where every pilgrim image is, who has charge of it, and who has had charge of it before.

## 2. Read these first

- **`CONTEXT.md`** (repo root) — the domain glossary. It is authoritative for vocabulary. Use these exact terms in code, UI copy, and commit messages. Do not invent synonyms.
- **`docs/adr/`** — twenty-two decisions that are hard to reverse. Read 0020 before adding a table or a write. Read 0001, 0003, 0011, 0016, 0018 and 0022 before changing authorization, user provisioning or how somebody enters, 0004 before touching charge of a Peregrina, 0005 before touching territory or Modalidad, 0006 before changing how the UI is tested, 0007 before touching a filter, a figure or an index, 0008 before touching pagination or a form's validation timing, 0009 before touching a colour, a typeface or a border, 0010 before touching who a Peregrina is in the charge *of*, 0012 before touching how a Peregrina is identified, 0013 and 0019 before touching a Código's número or a Fecha de consagración, 0014 before touching Extraviada or borrar — a Peregrina has no baja, 0015 before touching a dropdown, a picker or a list's search, and 0017 and 0021 before touching a planilla — the Excel export or the import. There are no passwords: entering is a link sent to the Usuario's own correo, or Google (ADR 0011, 0018).
- **`docs/PRODUCTION-PLAN.md`** — current state, phases, and open questions.

## 3. Tech stack

- **Framework:** Next.js 16 (App Router), TypeScript strict. `next lint` no longer exists; the entry point is the ESLint CLI, and `eslint-config-next` ships flat config directly
- **Database:** Neon Postgres
- **ORM:** Drizzle
- **Auth:** Neon Auth (Managed Better Auth), identity in the `neon_auth` schema. **There are no passwords**: `email_and_password` is off upstream and `credentials` is off in the provider, so entering is a magic link to the Buzón (one hour, single use) or Google. Four settings live only in Neon Auth's API and not in this repo — the `magic_link` plugin on with `expires_in: 60` **minutes**, `disable_sign_up` false, `email_and_password` off, `organization` off — so a change to how somebody enters is verified by hand against the running app, never by the suite (ADR 0011)
- **Styling:** Tailwind CSS v4, with own primitives — no component library
- **Client data:** server components and server actions. TanStack Query is the chosen answer *when* a screen needs client-side fetching, and is deliberately **not installed yet** — nothing does. The one client-side read in the app, the territory picker, is an effect with three explicit states
- **Validation:** Zod
- **Planillas:** `exceljs`, on the server only and behind `src/modules/planilla/planilla.libro.ts`. Externalised in `next.config.ts`, which also lifts the server-action body limit to 3 MB so a planilla arrives (ADR 0017)
- **Tests:** Vitest, in two projects. `node` runs the services against a real Postgres; `navegador` runs the accessibility suite in Chromium through Playwright, with axe-core. `pnpm test` runs both — see `docs/TESTING.md` and ADR 0006

## 4. Architecture

Router–service–repository, one module per entity under `src/modules/<entity>/`:

- **`*.router.ts`** — Next.js server actions. Resolves the Actor, delegates, revalidates cache. No business logic.
- **`*.service.ts`** — all business rules. Takes an `Actor` as its first parameter, always, and asks `capacidades` what that Actor's rol may write. Every write wraps its body in `enNombreDe(actor, …)`: one transaction, signed for the registro de cambios (ADR 0020). A write outside it lands in `cambio` with no Usuario.
- **`*.repository.ts`** — Drizzle queries only. No rules, no permission checks. Excludes soft-deleted rows by default. Runs its SQL on `conexion()`, never on `db`, so a read inside a write sees that write.
- **`*.schema.ts`** — Drizzle table and enum definitions.
- **`*.types.ts`** — DTOs and input types. Never leak Drizzle row types past the service.

Shared enums live in the module that owns the independent entity, re-exported by dependents. Imports between modules are one-way, and the chain is `territorio` → `misionero` → `peregrina` → `asignacion` → `tablero` and `planilla`.

`tablero` is the one module with no table: no schema, no repository. It composes the other three's repositories into the dashboard's figures, and nothing imports it — see ADR 0007. An aggregate over a table belongs in *that table's* repository, beside the filters its list read uses.

`planilla` sits at the same end of the chain and nothing imports it either (ADR 0017). It exports the two listados as `.xlsx` with their own filters, and imports Misioneros — each with an optional image handed to them — and images on their own, all or nothing, skipping what is already loaded (ADR 0021). Its repository has no table: it is the one transaction that spans three, and each table is still written by its own repository with the transaction passed in (`insertarVariosEn`, `insertarVariasEn`, `abrirEn`).

That direction between Misionero and Peregrina **reversed** in issue 3 (ADR 0004). Charge used to be `misionero.peregrina_id`; it is an Asignación now, and the only pointer left is Peregrina's denormalised `misioneroActualId`. One rule is explicit rather than implied: a service may read another module's **repository** for a cross-entity guard, never another module's **service** — that is what would create a cycle. A use case that writes across modules is the one place services are composed: a function in the downstream module (`asignacion.alta.ts`, Misionero o Matrimonio con su imagen) calls each module's service inside one `enNombreDe`, so every guard runs once and a refusal anywhere rolls back the whole thing. Never restate another module's rules to avoid calling its service.

## 5. Access control

Four rols. What separates them is what they may *do*, and since ADR 0018 also **where**:

- `admin`, `asesor_nacional` — **configure**: Usuarios, Invitaciones, Territorio (`configura` in `src/lib/authorization/capacidades.ts`). They read and write the whole country.
- `responsable_diocesano` — **loads** Peregrinas of every Modalidad, Misioneros and Asignaciones, **of one Diócesis/Localidad**. One account per Diócesis/Localidad, a Gmail shared by its Responsable and its jóvenes (ADR 0022) — so the registro de cambios and «Registrada por» name an account, never a person, and no UI copy may imply otherwise.
- `dirigente_joven` — **loads** only `JOV` Peregrinas and their Asignaciones, and Misioneros, **of one Diócesis/Localidad**. **No longer handed out** (ADR 0022): `exigirRolQueSeDa` refuses it on an invitation or a change of rol and `rolesAsignables` does not offer it. Kept in the enum; an account that already has it keeps working.

The two loading rols carry a Diócesis/Localidad (`llevaDiocesis` in `src/lib/permissions.ts`; the `users_diocesis_segun_rol` and `invitacion_diocesis_segun_rol` checks hold it in the database), and the other two carry none. They share a rank (`superaEnRango` in `src/db/schema/users.ts`, the one definition of rank): neither manages the other and neither invites anybody. Otherwise a Usuario may only create or manage Usuarios of a strictly lower rank — with one exception settled on 2026-07-25: an `admin` is a real person and may invite another admin, promote an existing Usuario to admin, and manage other admins — never their own row (`UserService` refuses a change of rol or a baja on yourself).

**The Diócesis/Localidad bounds reads and writes** (ADR 0018). A service reads a single record through a guard that calls `exigirDiocesis`, and a list through `acotarALaDiocesis`, which forces the territorial filter and refuses one for another Diócesis typed into the address. A write checks every Diócesis it touches — where the record is and where it is going. Moving an image, a Misionero or a Matrimonio to another Diócesis is refused while it has an open Asignación, for every rol.

**Image and Tenedor share a Diócesis/Localidad.** `AsignacionService.asignar`, `entregar` and `corregir`, and a planilla's revisión, refuse an entrega across Diócesis **for every rol, admin included**: it is a rule of the Campaña, not a permission.

**The Modalidad bounds writes, never reads.** `exigirModalidad(actor, modalidad, operacion)` runs in every write on a Peregrina and every Asignación write — on an edit, against the Modalidad the image has *and* the one it is given. A screen does not offer what the service would refuse: write controls are gated with `cargaLaModalidad`, pickers that end in an entrega read `listParaEntregar`/`listDisponibles` and keep only the images of the receiver's Diócesis, client forms read the Actor's Modalidad from `useModalidadPropia()`, and `SelectorDeTerritorio` fixes the Diócesis when the Actor has only one.

Two rules hold everywhere (ADR 0001 and ADR 0003):

- **Every service method takes an `Actor` first.** The Actor carries the rol and the Diócesis/Localidad the checks need. Where an operation has no Usuario behind it — seeds, migrations, cron — pass `ACTOR_DE_SISTEMA` so the intent is visible.
- **A Usuario with no application-level record is unauthorized.** Never default an unknown authenticated user into a role — `users.role` has no default. Provisioning is invitation-only and hierarchy-respecting; nobody self-registers.

All of the live authorization is in `src/lib/authorization/capacidades.ts`.

Misioneros are data entities. They have no credentials and never sign in.

## 6. UI/UX guidelines (critical)

The primary users are often older adults, entering records by hand. The forms carry the whole project; a planilla is for the day twenty Misioneros arrive at once (ADR 0017), and it reuses the forms' Zod schemas row by row rather than restating them.

- **The design system exists; use it, do not restate it.** Tokens are declared in `src/app/globals.css` and nowhere else: `tinta`/`tinta-suave` for text, `papel`/`fondo` for surfaces, `borde`/`borde-fuerte` for edges, `accion`/`peligro` for the two kinds of consequence, the four `*-fondo`/`*-tinta` state pairs, and `radius-control`/`radius-tarjeta`. The visual identity comes from schoenstatt.org.ar and is a second set beside those: `azul`/`azul-noche`, `celeste`, `oro`/`oro-tinta`, `lienzo`, `borde-suave`, `radius-marco` and `font-marca` — Inicio is the only screen wearing it so far, and ADR 0009 says what the site's own palette could *not* keep (its celeste and its dorado are not text colours, and its grey border is 1.3:1). The filete celeste goes **inside** a card's border, never in place of it. The primitives in `src/components/` read them: `Boton`/`BotonEnlace`, `Campo`, `AreaDeTexto`, `Eleccion`, `Buscador`, `CampoDeBusqueda`, `Tarjeta`, `Insignia`, `Mensaje`, `Volver`, `Dialogo`, `ConfirmarAccion`, `Paginador`, `Barras`, `Columnas`, and the three separate `EstadosAsincronicos`. A screen that writes its own `border-neutral-400` has opted out of the accessibility floor, which is a property of the token layer rather than something each page remembers.
- **Accessibility, and what enforces each part.** 18px root on `html`; 4.5:1 for text and 3:1 for borders and focus, verified pairing by pairing in `src/app/contraste.test.ts`; 48px minimum targets, which `min-h-12` clears at 54px; one `:focus-visible` rule in `globals.css` whose ring is *geometry* rather than hue, so it works for somebody who cannot tell the colours apart. Never use a subtle hover effect as the only affordance — every `Boton` variant carries a border, which is why there is no ghost variant.
- **The two test files are complementary.** `contraste.test.ts` proves the token values clear their ratios against each other. The `navegador` project proves the components actually use them, by mounting them with the real stylesheet and reading computed styles. A perfect palette applied to nothing passes the first and fails the second.
- **Status never lives in colour alone.** Roughly one man in twelve cannot use the hue. `Insignia` and `Mensaje` each carry a glyph and a word; the glyph is `aria-hidden` because it is reinforcement, not a second thing to learn.
- **`Mensaje` derives its ARIA role from its tone.** `alerta` interrupts, everything else does not. A confirmation announced as an alert cuts a screen reader off mid-sentence; a refusal announced as a status is never read out at all. Do not choose the role at the call site.
- **Simplicity over density:** no nested menus, no dense tables.
- **Stepped flows:** complex actions are paginated — "Paso 1: Elegir Misionero" → "Paso 2: Elegir Imagen" → "Confirmar".
- **Every async surface has three states:** loading, error with a retry, and empty. A silently blank table is a bug.
- **Spanish throughout**, including validation messages.
- **Responsive:** must work one-handed on a phone.
- **Native `<dialog>`; our own dropdown.** The browser gives the dialog focus trapping, Escape handling and focus restore for free. The `<select>` is no longer native (ADR 0015): `Eleccion` is a button-and-listbox combobox, so its keyboard handling and its 48px rows are ours, and the `navegador` suite holds them. A list that can run to hundreds — Peregrinas, Tenedores — is a `Buscador`, one field that searches and chooses; never a search box above a separate picker.
- **Lists search as you type, with no Buscar button.** `CampoDeBusqueda` with `useBusquedaEnVivo` writes the address after a 350 ms pause (Enter at once), with `router.replace`, back on page 1. A control that clears the search alongside other filters calls `vaciar()` first, or the pending pause writes it back.

## 7. Coding rules

- **Styling:** Tailwind utilities only. Tokens in a `@theme` block. No inline `style={{}}`, no bespoke CSS class systems, no CSS modules. This is a lint rule and not an aspiration: `no-restricted-syntax` in `eslint.config.mjs` fails `pnpm lint` on a `style={{}}` attribute, a `.module.css` import, or any `.css` import that is not `globals.css`. Do not add an `eslint-disable`; if a value is missing, add it to `@theme`.
- **Write the utility, not the variable.** Tailwind v4 mints utilities from `@theme`, so it is `bg-accion`, `text-tinta`, `rounded-control` — never `bg-[var(--color-accion)]`. Anything that is *not* meant to become a utility belongs in `:root` instead, which is why the focus ring's geometry lives there.
- **Validation:** Zod schemas are the source of truth for input shapes; infer types from them. Parse at the router boundary — invalid input must never reach a service.
- **A Código's letters are derived; its número may be typed.** Format `[Provincia Modalidad Número]`, the número padded to five digits by `componerCodigo`; `normalizarCodigo` is the one reading of a typed or painted Código (ADR 0019). The Provincia and Modalidad always come from the image; the número is typed when the image already carries one, or left empty and taken as the highest + 1 for that pair. The **only** check is that the Código does not already exist — anywhere, every territory included; never that it is consecutive (ADR 0013). Only a changed número recomposes a Código; a change of territory or Modalidad does not. The other typed label is the **Numeración anterior** of an image labelled before that format — free text, never parsed, not unique — and an image carrying only that gets its Código later through `PeregrinaService.generarCodigo`. Name an image by its **Identificación** (`IDENTIFICACION` in SQL, `identificacionDe` in TypeScript), never by `codigo`, which can be null (ADR 0012). There are **sixteen** Modalidades, as three-letter codes — build any picker from the enum through `MODALIDAD_LABELS`, never from a hand-written list. Never parse a Código to derive territory or permissions.
- **Soft delete for people and territory; a Peregrina is borrada or it exists.** Misionero, Matrimonio, Usuario and the territories are given de baja, never destroyed, because Asignación history must keep resolving to real names; each carries `bajaAt`, repositories exclude those rows by default, and a caller wanting them passes `incluirBajas`. A Misionero's baja is **refused while an Asignación is open**. **A Peregrina has no baja and no `bajaAt`** (ADR 0014): lost is the Estado Extraviada, which stays in every list, and gone is `PeregrinaService.borrar`, the one `delete`, which destroys the image **and its Asignaciones** in one transaction — allowed with history, behind a warning in the dialog that names what is lost. On screen it is **Borrar**, never Eliminar.
- **Charge changes in exactly one place.** `AsignacionService.asignar`, `entregar`, `devolver` and `corregir` — plus a planilla, which opens periods for the Misioneros it creates with `AsignacionRepository.abrirEn` inside its one transaction, after applying `asignar`'s guards in its revisión (ADR 0017). A Peregrina has at most one open Asignación, enforced in the service *and* by a partial unique index on open rows. Never write `peregrina.misioneroActualId` outside `AsignacionRepository`: it is derived from the open Asignación, in the same transaction.
- **Estado is about the image, not about who has it.** `activa`, `en_reparacion`, `extraviada`, plus the legacy `inactiva`, which is readable and excluded from new entry (`ESTADOS_SELECCIONABLES`). Setting the Estado to `extraviada` deliberately leaves the open Asignación open — closing it deletes the answer to "who had it". There is no other kind of extraviada.
- **A Fecha de consagración is a `date` read as a string** (`AAAA-MM-DD`), never a `Date`, so no time zone moves it a day. One rule for all three schemas: `fechaDeConsagracionSchema` in `src/lib/consagracion.ts`.
- **TypeScript:** strict. No `any`. Do not export Drizzle row types from a module's public surface.
- **Indexes:** queries backing dashboard filters must be covered — and covered by *measurement*. `src/modules/tablero/tablero.planes.test.ts` seeds volume and asserts the plan of the SQL the repositories actually emit. Three of the five indexes written for issue 5 were deleted because the planner never chose them; do not add one without a plan that names it (ADR 0007).
- **Lists are paginated, and the page lives in the address too.** `FILAS_POR_PAGINA` and `?pagina=` are declared once in `src/lib/paginacion.ts`; the reads are `listPagina` on each service, and the control is `Paginador`. The total is always an aggregate over the *same* predicate as the rows — never `filas.length` — and a page past the end is clamped in the service, never answered with an empty list. An `order by` that can tie needs a unique tiebreaker before it gets an `offset` (ADR 0008).
- **A form tells somebody as they leave a field, not only on submit.** `useValidacionAlSalir(schema)` validates one field on blur against the same Zod schema the router parses, clears the message when the value changes, and renders through `Campo`'s `error` prop. Never write a second copy of a rule for the client (ADR 0008).
- **Filters are one schema, and it lives in the address.** `filtrosDeInventarioSchema` (Estado, Modalidad, Tipo, tenencia, territorio, Región, Identificación) is shared by the tablero and every list; its territorial half is in `territorio.types` because the import chain runs one way. A territory in it is a filter somebody chose, never a boundary on what they may see. An unrecognised enum value is dropped, because that is a typo rather than an escalation.
- **Counts are aggregate queries.** Never fetch rows to count them, and never derive a figure on the client: that is what the previous dashboard did, and it made every number a count of the page size.
- **Errors:** throw typed domain errors from `src/lib/errors.ts`; routers map them with `aResultado`, which is the one translation from error to response. Log every authorization denial with `registrarDenegacion`.
- **Tests:** any change to what a rol may write requires a test proving the write outside it is refused and leaves the record intact — `src/lib/authorization/capacidades.test.ts`. The negative half is the test. This is the one suite that must never be skipped.

## 8. Notes for agents

- If this file and `CONTEXT.md` ever disagree, `CONTEXT.md` wins — and fix this file.
- **A new enum value cannot be used in the transaction that adds it**, and Drizzle wraps each migration file in one. Split the addition and the first use into two files.
- **`drizzle-kit generate` prompts interactively** when a column is added while another is dropped, and there is no `--force`. Split the diff into an additive migration and a dropping one — which is also the order a backfill needs.
- **Transactions work in production now.** `src/db/index.ts` uses `neon-serverless`, not `neon-http`, which throws on `db.transaction` — a bug that would have passed the suite and failed only on deploy (ADR 0004).
- Local `main` and `origin/main` have unrelated histories. Work happens on **`trabajo`**, cut from `origin/main` — that is the baseline. The Prisma prototype survives on `main` and `archivo/prototipo` as a **UI reference only**; its screens are ported across during issue 4. Never merge the two histories.
- **`pnpm`, not `npm`.** `pnpm-lock.yaml` is authoritative; `package-lock.json` was removed.
- **`globals.css` imports Tailwind in three pieces, unlayered, and must stay that way.** `@neondatabase/auth` ships its own Tailwind build *without* a cascade layer, and an unlayered rule beats every layered one regardless of specificity or order — so its preflight (`*{border:0 solid}`, `h1{font-size:inherit}`) silently won over our `@layer utilities`. Cards and pills rendered borderless and `text-4xl` rendered at 18px, on every screen, while `pnpm test` passed: the `navegador` project imports `globals.css` through Vite, so it never sees the vendor sheet. Restoring `@import "tailwindcss"` brings the bug back. A change to how a utility lands on the page has to be checked in the running app, not only in the suite.
