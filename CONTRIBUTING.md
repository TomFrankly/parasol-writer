# Contributing

Thanks for helping. Parasol Writer is the demo app for [Parasol UI](https://github.com/TomFrankly/parasolui),
so changes should keep it a clear example of building on the kit.

1. You need Node 24 or later. Run `npm install`, then `npm run dev` and open http://localhost:5410.
2. Before you open a pull request, run the checks and fix what they report:
   ```sh
   npm run check
   npm run check:design
   npm test
   npm run build
   ```
3. Keep UI text in US English and use the names other apps use for things.
4. `npm test` also checks the Notion version (`notion/`). If one of its tests fails after a change to Writer,
   [notion/README.md](notion/README.md) says what to do.
5. The kit's packages are copied into `parasol/`. Change them only to fix a kit bug, and note the change
   in `docs/build-log.md` so it can go back into the kit.

By contributing you agree that your contribution is licensed under the MIT license.
