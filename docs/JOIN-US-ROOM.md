# The "Join us" room (1.4.13)

The official community shows the volunteer roles page in a room called
"Join us", in the place of the conversation, the same way the "Release notes"
room shows the release notes. Nobody writes there.

## Where it comes from

- Text: `docs/vagas.md`, the page text, word for word, in English.
  After any change: `node scripts/gerar-vagas.mjs` (writes
  `packages/ui/src/vagas/vagas.gen.ts`; `vagas.test.ts` fails when it is out of date).
- Page: `packages/ui/src/screens/chat/Vagas.tsx`, styles in `packages/ui/src/styles/salaDeVagas.css`
  (Aurora spacing: `node scripts/gerar-aurora-espacos.mjs`).
- Which room: `ehSalaDeVagas` in `packages/ui/src/lib/oficial.ts`. A text room in the
  official channel with the layout `vagas`, or named "Join us" / "join-us". In any
  other channel the same name and layout are a normal room.
- Apply: a `mailto:orwell.eu@proton.me` link with the subject "Volunteer: <Role>".
  The desktop app hands only that address to the mail program (`correioDeOrwell` in
  `apps/client/src/main/links-externos.ts`).

## Steps for the founder (once, after 1.4.13 is live)

The room is not created by the server or the app: like the release notes room, the
founder of the official community creates it.

1. Open the official community (Orwell) and press `+` next to the rooms, or New room.
2. Under Kind, choose **Join us**. The name fills in as "Join us"; keep it (the room identifier is internal and never shown).
3. Leave the category the same as the "Release notes" room.
4. Create. The room is born read-only for everyone (only admins can write).
5. Check the order: the room goes to the end of its category. If it is not right after
   "Release notes", drag it there.

## Mixed versions

- 1.4.13 and later: the room shows the page, with no writing bar.
- Older apps do not know the `vagas` layout and read a text room: an empty room. It is
  read-only for everyone, so the writing bar is locked there too.
