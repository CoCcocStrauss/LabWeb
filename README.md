# LabWeb

*When a social feed gets crowded, do readers give more weight to the argument, the author, or the likes?*

As a research assistant at Peking University, I designed a behavioral experiment and built a simulated social media feed to study what people choose to share and how their views change.

## What a share leaves out

A reader can share a post straight from its opening line. Another reader might open the full post, consider the argument, collapse it, and then use the same share button.

![Two paths to sharing from a preview. The reader can stay on the preview or open and collapse the full post before sharing.](docs/images/reading-paths.svg)

I built the [reading tracker](app/protocol/v5/lib/readingProtocol.ts) to record both where a share happened and whether the reader had previously opened the post. It also tracks when the full text is on screen, pausing when the reader scrolls past it or switches tabs. That measures an opportunity to read. Attention and persuasion are separate questions.

## From browsing to judgment

Participants report their views before and after browsing a timed feed. They choose which posts to open, like, or share. Some feeds show engagement counts or labels suggesting that AI may have generated a post.

I also built a [text-only evaluation](app/protocol/v5/components/BlindPage.tsx) that removes author and engagement cues. Readers rate agreement and persuasiveness separately. Someone can agree with a conclusion while finding the argument weak.

## Engineering the experiment

I used **Next.js and TypeScript** for the interface and server routes, with **Supabase (PostgreSQL)** for session storage.

| Design challenge | Implementation |
| --- | --- |
| Keep short and long feeds comparable | [Block randomization](app/lib/blockRandomize.ts) balances stance, argument quality, and source credentials. |
| Keep the same feed after a refresh | The [study flow](app/protocol/v5/Flow.tsx) saves post order and [cue assignments](app/lib/postCues.ts) with the session. |
| Account for interrupted sessions | The client [saves progress periodically](app/lib/readingProgress.ts). The [server](app/api/reading-progress/route.ts) checks the posts, cues, and timings against the session. |

## Next study

A longer feed offers more choices but leaves less time per post under a fixed deadline. I plan to vary feed length and time pressure independently, then compare free browsing with a task where everyone rates each post. This would help distinguish **what people choose to open** from **how they judge what they see**.

<details>
<summary>Run the local tests</summary>

Use the Node.js version in [`.nvmrc`](.nvmrc). These checks run without a live study session or production credentials.

```sh
npm ci
npm test
npm run test:cues
```

The tests cover session recovery, post selection, blinded evaluation, and the [distribution and display of experimental cues](scripts/test-post-cues.cjs).

</details>
