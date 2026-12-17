# Attribution Guide

Structured exercise metadata in `data/` (including `exercises.json`, `exercises.csv`, `taxonomies.json`, `muscles/`, `equipment/`, `crosswalk-*.json`, and `i18n/`) and `schema/` is licensed under [CC BY 4.0](./LICENSE).

You can use this structured metadata in commercial, indie, and open-source production apps at zero cost as long as you give clear credit to MoveKit. Adding `rel="nofollow"` or `rel="noopener"` is fine.

## Copy-Paste Attribution Snippets

### Markdown (README, docs, about page)

```markdown
Exercise data by [MoveKit](https://movekit.com), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
```

### HTML (website footer, app credits, web view)

```html
<p>
  Exercise data by
  <a href="https://movekit.com" rel="noopener">MoveKit</a>,
  licensed under
  <a href="https://creativecommons.org/licenses/by/4.0/" rel="noopener nofollow">CC BY 4.0</a>.
</p>
```

### Plain Text (mobile app settings screen, About modal, JSON notice)

```text
Exercise data by MoveKit (https://movekit.com), licensed under CC BY 4.0.
```

### React / React Native Component

```tsx
export function MoveKitAttribution() {
  return (
    <span>
      Exercise data by{" "}
      <a href="https://movekit.com" target="_blank" rel="noopener noreferrer">
        MoveKit
      </a>{" "}
      (CC BY 4.0)
    </span>
  );
}
```

## What Is NOT Covered by CC BY 4.0

- **Watermarked 3D previews (`previews.movekit.com`):** The `preview` MP4 and `poster` WebP URLs in the JSON/CSV are provided strictly for local development, staging, and evaluation. Do not ship watermarked previews in production apps, mirror or redistribute them, remove watermarks, or train AI models on them.
- **Clean 3D H.264 MP4 clips, exact first-frame posters, and audited coaching cues:** Licensed commercially via a one-time MoveKit pack (Starter US$199, Home US$269, Gym US$329, Complete US$399, localized by country, API access included) for self-hosting in your app or on your own CDN. Paid commercial licenses require **no** attribution.

See [NOTICE](./NOTICE) and [https://movekit.com/license](https://movekit.com/license) for full terms.
