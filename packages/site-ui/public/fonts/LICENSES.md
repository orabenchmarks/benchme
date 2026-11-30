# Bundled typefaces

Every file here is the latin subset of a variable font, taken unchanged from the `@fontsource-variable/<family>`
package of that name (version 5.3.x), and is licensed under the **SIL Open Font License, Version 1.1**
(https://openfontlicense.org). The licence permits bundling and redistribution with software; the fonts are not sold
on their own, and their reserved names are not used for modified versions (none is modified).

| File | Family | Copyright |
| --- | --- | --- |
| `fraunces.woff2`, `fraunces-italic.woff2` | Fraunces | 2020 The Fraunces Project Authors (github.com/undercasetype/Fraunces) |
| `playfair-display.woff2`, `playfair-display-italic.woff2` | Playfair Display | 2017 The Playfair Display Project Authors (github.com/clauseggers/Playfair-Display), with Reserved Font Name "Playfair Display" |
| `newsreader.woff2` | Newsreader | 2020 The Newsreader Project Authors (github.com/productiontype/Newsreader) |
| `inter.woff2` | Inter | 2016 The Inter Project Authors (github.com/rsms/inter) |
| `dm-sans.woff2` | DM Sans | 2014 The DM Sans Project Authors (github.com/googlefonts/dm-fonts) |
| `manrope.woff2` | Manrope | 2019 The Manrope Project Authors (github.com/sharanda/manrope) |
| `outfit.woff2` | Outfit | 2021 The Outfit Project Authors (github.com/Outfitio/Outfit-Fonts) |
| `space-grotesk.woff2` | Space Grotesk | 2020 The Space Grotesk Project Authors (github.com/floriankarsten/space-grotesk) |
| `bricolage-grotesque.woff2` | Bricolage Grotesque | 2022 The Bricolage Grotesque Project Authors (github.com/ateliertriay/bricolage) |
| `plus-jakarta-sans.woff2` | Plus Jakarta Sans | 2020 The Plus Jakarta Sans Project Authors (github.com/tokotype/PlusJakartaSans) |
| `jetbrains-mono.woff2` | JetBrains Mono | 2020 The JetBrains Mono Project Authors (github.com/JetBrains/JetBrainsMono) |

A family is added by copying its `latin-wght-normal` file here under the family's name, adding a row above, and
registering it in `src/fonts.ts`; a test holds the files and the registry to each other.
