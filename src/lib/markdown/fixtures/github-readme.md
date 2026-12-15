# tiny-cli

[![npm](https://img.shields.io/npm/v/tiny-cli.svg)](https://www.npmjs.com/package/tiny-cli)
[![CI](https://github.com/example/tiny-cli/actions/workflows/ci.yml/badge.svg)](https://github.com/example/tiny-cli/actions)

A small command-line tool for renaming files in bulk.

<p align="center">
  <img src="docs/demo.gif" width="600" alt="Demo">
</p>

## Install

```bash
npm install -g tiny-cli
```

## Usage

| Flag | What it does |
|------|--------------|
| `-n` | Dry run      |
| `-r` | Recursive    |

1. Pick a folder.
2. Run `tiny-cli rename '*.JPG' '{name}.jpg'`.
3. Check the output.

<details>
<summary>Advanced options</summary>

Use `--pattern` to pass a regular expression.

</details>

## License

MIT © Example
