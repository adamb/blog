---
title: "Grandma Got Run Over by a Gringo"
date: "2026-12-25"
slug: "grandma-got-run-over-by-a-gringo"
---

# Grandma Got Run Over by a Gringo

![Newspaper intro from the Christmas crab video.](/assets/grandma-crab-poster.jpg)

<div class="video-embed">
<iframe src="https://www.youtube.com/embed/rSkd757cuYE" title="Grandma Got Run Over by a Gringo" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen loading="lazy"></iframe>
</div>

A few months back Loan totaled her Tesla, swerving to miss a crab. In Río Grande. Of course.

Our friend [@varelanation](https://www.instagram.com/varelanation/) made her a fake front page for it. Local hero. The crab declined to comment.

![Satirical Puerto Rico Times front page by @varelanation: Local Hero Loan Swerves to Save Crab](/assets/grandma-crab-newspaper.jpg)

Then [@sgill](https://www.instagram.com/sgill/) wrote a Christmas song about it. [*Grandma Got Run Over by a Gringo*](https://suno.com/s/lRJtTS3OUWBl5pby). Almost seven minutes of Caribbean disco, cuatro, sleigh bells, and a telenovela argument about whether Grandma was wearing her red dress.

So I made a video to go with the song. You can play it right here.

I made it in T3 Code on Roux, with Antigravity and Neon. Neon on the high setting. ComfyUI on the 4090, models already sitting on disk, ffmpeg to stitch it together. Every pixel was made here.

One funny problem. Early on the crabs kept growing tiny human faces. Grandma got lipstick. Grandpa grew a mustache. Then I watched the first 1080p cut on the TV, and actual human grandmothers had wandered into the crab scenes. One showed up on the carretera with a paper fan. Another turned up underwater in a purple robe, hanging out with the crabs like that was normal.

![A human grandma in a straw hat walking beside Grandma Crab on the carretera](/assets/grandma-crab-glitch-carretera.jpg)

*Say "Grandma" to the video model, and it draws a grandma.*

![A human grandma in a purple robe standing underwater with a crowd of crabs](/assets/grandma-crab-glitch-sea.jpg)

*Under the sea. Also under the sea: grandma.*

So I stopped saying Grandma. Just "the lone red crab." That fixed it.

![Grandma Crab on the carretera, mistletoe in claw, no surprise human grandma](/assets/grandma-crab-still.jpg)

Merry Christmas to all the little crabs of Puerto Rico. Drive safely, gringos.

## Geek Section

This is the actual process. Local only. No cloud image or video APIs.

I ran the whole video job in T3 Code on Roux. Antigravity for the agent, Neon on high for the model. This blog post is T3 Code on Roux too, but with Grok Build. Grok Build seems better at writing blog posts.

The box is Roux, the Linux machine in the closet. RTX 4090, 24 GB of VRAM, 64 GB of RAM. [ComfyUI](https://www.comfy.org/) 0.43.0 is already running there. Most of the weights were already on disk from the earlier [Zappa](/2026/08/local-gpu-video-with-grokbot/) and [alien riff](/2026/10/local-alien-video-riff/) videos. Hugging Face is where those models live. This project mostly reused them.

First I pulled the lyrics off the [Suno page](https://suno.com/s/lRJtTS3OUWBl5pby) and lined them up to the MP3 with Whisper. Then a 30-shot storyboard. 106 cuts once the chorus repeats. 141 captions, timed so my mom can read them. The whole song is 6:58.

Stills next.

[Flux.1 Schnell](https://huggingface.co/black-forest-labs/FLUX.1-schnell) painted the crabs, coquis, pasteles, and Christmas lights. Four steps, fast, already on the card.

Loan was harder. A still of her has to look like her. I started with [Qwen-Image-Edit 2509](https://huggingface.co/Qwen/Qwen-Image-Edit-2509), then trained a tiny custom LoRA from 17 solo photos of her with Ostris AI Toolkit on the same 4090. About 22 minutes. After that, [Flux.1 Dev](https://huggingface.co/black-forest-labs/FLUX.1-dev) plus that LoRA held her face and the white lace dress a lot better.

![Contact sheet of the 30 keyframes used in the video](/assets/grandma-crab-contact-sheet.jpg)

Then the stills had to move.

Crab and scenery shots went through [LTX-2.5](https://huggingface.co/Lightricks/LTX-2.5) 22B distilled, INT8, so the 22B model actually fits in 24 GB. About 35 seconds for a 4-second clip.

Loan shots went through [Wan 2.2](https://huggingface.co/Wan-AI/Wan2.2-I2V-A14B) 14B image-to-video. LTX kept morphing her face mid-clip. Wan held it.

Even then, someone who knows her face could still see a cousin. So I ran a local face-lock pass: InsightFace to find the face, a swap from an average of 7 photos of Loan, then GFPGAN to put the detail back. Sunglasses shot stayed untouched.

ffmpeg did the boring part. Crossfades, burned-in captions, the real song muxed on top, 1080p master for YouTube. The 1080p crab pass took about 16 minutes on the 4090. Then the TV watch, the surprise grandmas, and a regen of those four shots with the word Grandma banned from the prompt.

Weights sat on Hugging Face first. After that it is electricity and a graphics card I already bought.
