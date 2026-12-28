# Game reviews

The reviews are at **https://omegaramyun.github.io/reviews/**

## Add a review

In Aggy Exegesis, press **Upload to GitHub Pages**. About a minute later the review is on the site and on the front page.

If Exegesis can't upload by itself, it saves one file. Drag that file into the [upload page](https://github.com/OmegaRamyun/reviews/upload/main) and press **Commit changes**.

**Change a review:** upload it again from Exegesis. The newest copy is the one people see.

**Remove a review:** open its file here, press the **⋯** menu, then **Delete file**. Do the same for the folder with its name, which holds its clips and pictures.

Everything here is public, including older copies in the history.

## Change how the site looks

The site is built by a small [Blood](https://github.com/anomalyco/blood) program in `generator/`. Edit `generator/main.blood`, then test it and build it again with Blood 0.0.26 on Linux:

```sh
cd generator
blood test
BLOOD_CPU=generic blood build --release -o reviews-gen
```

Commit `main.blood` and `reviews-gen` together: the site runs the built program, not the source.

`build.mjs` is the older builder and makes the same site. To go back to it, change the build line in `.github/workflows/site.yml` to `node build.mjs`.
