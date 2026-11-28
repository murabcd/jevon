# Fev: a Flomni decision service

Research date: 22 October 2026. Recommendation and experiment design; no models were trained or benchmarked in this research.

## Decision

Build Fev around a reusable model that reads customer text plus runtime intent definitions and returns scores over allowed routes. Benchmark open checkpoints before investing in Flomni training. If adaptation is necessary, train across Russian support tasks and changing intent schemas, then release one shared checkpoint. Make new customer intents a configuration and validation task.

The acceptance test is whether a previously unseen intent can be introduced from a description and a few boundary examples, without updating weights, while preserving routing quality. A classifier that requires another customer-specific training cycle misses the central business goal even if its inference is cheap.

## Strategy context supplied by the user

The attached screenshots describe replacing Megamozg request classification and bot branching, with a proposed 31 December 2026 target. They call for preserved quality on an independent test set, explicit critical-class thresholds, a new/changed class ready within one working day, measured cost per 1,000 requests and setup labor, latency/error limits, tested fallback, and seven stable production days before retiring the old classifier.

The follow-up raises an unverified concern that self-hosting quality models could cost more than Megamozg, especially where foreign APIs are unavailable to customers. It proposes a decision node in the existing builder, with one connected output per classification choice. These are stakeholder inputs and proposed acceptance criteria, not authorization to migrate production or commit to the date. The first screenshot is cropped at its right edge; no missing wording is assumed.

## What the named options actually provide

| Candidate | Verified facts | Proposed role for Fev |
| --- | --- | --- |
| Kev | Open System One implementation; family includes 0.8B, 4B, 9B and 27B checkpoints. Kev-4B is a LoRA adapter plus pointer head on Qwen3.5-4B-Base. Its card lists English and treats other languages as out of scope. | Compact reference implementation and benchmark candidate; Russian capability must be established locally. |
| Clef-flash | Cloudflare's Apache-2.0 9B decision model, with a joint schema head and per-option probabilities. A Jev/SystemOne interface is documented. | Strong candidate to benchmark before building a custom model. |
| Clef | Cloudflare's larger Apache-2.0 27B model. | Quality reference; deploy only if its measured gain warrants its resources. |
| Clairic | Cloudflare's System One extraction model, announced 19 October 2026 as a hosted preview. It returns typed values rather than choosing from a supplied option list. Cloudflare says open weights are planned. | Relevant to structured field extraction alongside Fev routing; not currently an available self-hosted foundation established by this research. |
| Laya multilingual | Additional relevant candidate: Apache-2.0, 322M mmBERT model, dynamic typed decisions. Its card reports substantial multilingual intent-classification limitations. | Low-resource baseline; multilingual branding is not evidence of Megamozg parity. |

Primary sources: [Kev repository](https://github.com/jaredpalmer/kev), [Kev-4B card](https://huggingface.co/jaredpalmer/kev-4b), [Clef-flash card](https://huggingface.co/Cloudflare/clef-flash), [Clef card](https://huggingface.co/Cloudflare/clef), [Laya multilingual card](https://huggingface.co/convaiinnovations/laya-multilingual).

Kev-4B's author reports 14.3 GB resident GPU memory and an MLX serving path for Apple Silicon. These are checkpoint-specific measurements, not Fev capacity estimates. Clef-flash's supplied eager example was tested on an H200; that fact alone does not establish a minimum GPU requirement. Use the model-specific decision loader and serving instructions: generic Hugging Face generation snippets do not demonstrate that the custom decision head is used correctly. [Kev measurements](https://huggingface.co/jaredpalmer/kev-4b), [Clef loader](https://huggingface.co/Cloudflare/clef-flash).

### Clairic and the broader Fev opportunity

The user clarified that the intended name was Clairic. Cloudflare distinguishes extraction (Clairic: values such as dates, numbers, text spans and lists) from decision making (Clef/Jev: a choice among supplied options). Its launch describes a pipeline combining extraction, decisions and a generative response. [Official announcement](https://blog.cloudflare.com/clairic-extraction-model/?ref=runtimewire), [release changelog](https://developers.cloudflare.com/changelog/post/2026-10-19-clairic-workers-ai/).

For Flomni, a proposed example is to extract an order number and requested delivery date, then route the request to the appropriate bot branch and pass the extracted fields into that branch. Fev could eventually expose both extraction and decision capabilities with shared schema/version management. Start with direct routing; add an extraction step where it supplies needed scenario variables or demonstrably improves routing enough to justify the extra latency and cost. Clairic is an architectural reference for this extension, while the available open decision models remain the immediate local benchmark candidates.

As checked on 22 October, Cloudflare documents Clairic at `@cf/cloudflare/clairic`, in preview, with 65,536-token context and $0.10 per million input tokens. Its API uses `fields` rather than the decision models' `questions`; it needs its own adapter and extraction evaluation. The announcement promises open weights later, so the hosted preview does not yet establish a local deployment path. [Model documentation](https://developers.cloudflare.com/workers-ai/models/clairic/).

## A practical route to Flomni-owned weights

Unsloth now documents converting an LLM into a decision model with a Clef-style head, LoRA/QLoRA, evaluation and serving. Its published examples report 4 GB training VRAM for Qwen3.5-0.8B and 8 GB for Qwen3.5-2B. These figures establish an accessible experiment, not sufficient Russian routing accuracy or production throughput. [Official decision-training guide](https://unsloth.ai/docs/basics/train-your-own-decision-model-with-unsloth).

The official [Qwen3.5-4B decision notebook](https://colab.research.google.com/github/unslothai/notebooks/blob/main/nb/Qwen3_5_%284B%29-Decision.ipynb) is a concrete starting point. Pin its revision, packages, dataset versions and settings; the guide presents multiple recipes with different hyperparameters. Preserve the head when saving adapters or exporting a merged model.

Proposed training experiment:

1. Start with a ready decision checkpoint as the baseline. Separately try a 2B/4B Qwen backbone plus a decision head through the official notebook.
2. Use Russian messages and relevant dialogue context, supplied intent definitions, and reviewed target routes. Include confusing neighboring intents, typos, mixed languages, unrelated requests, multiple intents and explicit uncertainty cases.
3. Vary option sets, descriptions, IDs and order during training. Hold out complete customers, intent families and later time periods to test transfer. Split before generating paraphrases; keep duplicates and conversation siblings together.
4. Train model behavior across tasks. Avoid one adapter per customer as the default: it brings back deployment and maintenance work whenever schemas change.
5. Fit confidence calibration on a separate calibration partition; choose routing thresholds there. Lock a final test partition before model selection is complete.

The [public typed-decisions dataset](https://huggingface.co/datasets/LocalLLaMA/typed-decisions) provides useful schema examples, but is English and synthetic. It cannot establish Russian customer-support quality. Synthetic examples can broaden training coverage; final acceptance needs independently reviewed real traffic.

One concrete packaging consideration: the inspected Unsloth decision conversion module has an `AGPL-3.0-only` header, while the cited open checkpoints declare Apache-2.0. Track training tooling, exported weights, base models and serving dependencies separately when selecting what ships. This is a source observation, not a determination of license obligations. [Inspected module](https://raw.githubusercontent.com/unslothai/unsloth/main/unsloth/models/decision_from_lm.py).

## How the builder node should work

The builder owns intent IDs, descriptions, boundary examples and links to scenario branches. Fev owns model inference and returns a probability distribution, model version and usage. Application code owns thresholding, fallback and branch execution.

```text
Customer message + relevant history + versioned node schema
                         |
                    Fev inference
                         |
             probabilities over allowed routes
                         |
           application validates and applies policy
                 /              |              \
         accepted route      uncertain       unavailable
              |                 |                 |
       connected branch   clarification/     configured local
                          operator branch    fallback branch
```

Provide a distinct out-of-scope choice and an uncertainty path: a closed list otherwise forces a winner. Missing context, low separation between competing intents and provider errors should remain distinguishable in traces. A high softmax score alone does not establish that an input belongs to the supported task.

Intent IDs must remain stable when display names change. Test renamed IDs and shuffled options explicitly. Inspect the token budget for the entire schema plus history; introducing many descriptive routes can make short messages expensive and can exceed small-model context limits. Any candidate-retrieval stage must separately prove that it retains the correct route.

For customers requiring processing inside their environment, all inference, examples, optional retrieval and fallback must remain there. An external model cannot serve as their implicit uncertainty fallback. Keep hosted and local deployments behind the same Fev contract, with deployment-specific approved capabilities.

The product promise should be reduced repetitive curation: definitions, a few reviewed boundary cases, a preview test and publication. Human review remains necessary for ambiguous taxonomy, business rules and acceptance; the amount of labor saved must be measured.

## Economics

Current primary documentation lists Clef-flash at $0.038, Jev at $0.042 and Clef at $0.24 per million input tokens, with no output-token charge. Sources: [Cloudflare pricing/model documentation](https://developers.cloudflare.com/workers-ai/models/clef-flash/), [Clef pricing update](https://blog.cloudflare.com/clef-faster-cheaper-multimodal/), [TypeSafe model reference](https://docs.typesafe.ai/models).

Calculated inference charges, assuming 4,000 billed input tokens per request, no retries or other services:

| Service | Per 1,000 requests | Per 300,000 requests |
| --- | ---: | ---: |
| Clef-flash API | $0.152 | $45.60 |
| Jev API | $0.168 | $50.40 |
| Clef API | $0.960 | $288.00 |

Actual tokenization, schema overhead, batching semantics and retries must be measured per provider. These are arithmetic scenarios, not Flomni traffic measurements or vendor quotes for an entire system.

Clairic extraction is an additional capability, priced at $0.10 per million input tokens: at the same hypothetical 4,000 billed tokens, $0.40 per 1,000 extraction requests or $120 per 300,000. A pipeline using extraction and routing must count both calls and their actual billed usage. [Clairic pricing](https://developers.cloudflare.com/workers-ai/models/clairic/).

For local deployment, calculate:

```text
monthly total = hardware/rental + idle capacity + redundancy + operations
              + amortized training/evaluation + fallback/review labor

cost per 1,000 decisions = monthly total / completed decisions * 1,000
```

As a hypothetical example, a $500 monthly inference deployment would need about 3.29 million monthly decisions to match Clef-flash's API inference charge at 4,000 tokens per decision, before additional local costs. That calculation does not show that the deployment can handle this traffic at the target latency. Measure peak concurrent load and headroom separately.

Gleb's concern is plausible at low utilization, but neither large-GPU necessity nor economic failure is established. Compare full Fev cost with actual Megamozg cost, including class setup and ongoing support. An API comparison alone cannot settle an in-environment deployment decision.

## First benchmark and migration gates

Proposed first experiment: one pilot bot, an independently reviewed set of approximately 1,000–3,000 Russian requests, and extra targeted coverage of critical classes. Size critical-class samples to the error bounds the business needs; the total sample count is not itself a safety guarantee.

Run Megamozg, pinned Jev, Kev-4B, Clef-flash and Laya multilingual on identical frozen decision inputs. Include Clef as a larger reference if accessible. Treat Dify as the deployed behavior baseline only where it actually represents Megamozg; Dify by itself is not evidence of Megamozg performance. External-provider evaluation uses only data authorized for that environment.

Measure macro-F1, per-class precision/recall, critical misroutes, automation coverage at accepted error rates, uncertainty/out-of-scope handling, calibration, p50/p95/p99 end-to-end latency, throughput, errors, actual tokens and total cost. Pair candidate errors with the baseline rather than comparing only aggregate accuracy.

Most importantly, withhold complete intents and introduce them later using descriptions and a small fixed example budget. Measure the operator time to make them production-ready without training. Reject any approach that only succeeds on previously learned customer labels.

Then choose the smallest model that meets the frozen gates. Shadow real traffic, canary one bot, test rollback and local fallback, and expand through the agreed registry. Disable Megamozg only after all in-scope scenarios satisfy the agreed quality/cost/latency limits and the seven-day stability criterion from the strategy notes. Treat 31 December as a target pending scope, staffing and benchmark results.

## What can be reused from this repository

The current Jevon repository is a local spreadsheet comparison dashboard, not yet a production classifier service. It already offers Jev/Dify comparison and latency/cost displays. Its README correctly distinguishes spreadsheet annotations from verified ground truth.

`server/api.ts` currently maps each category label to the same string as its definition, pins Jev 1.13, and forwards the selected category plus one confidence value. `scripts/compare-dify.ts` caps its CLI sample at 100. These are current source observations; existing comparison results do not prove the Fev acceptance criteria.

The next implementation slice should add a provider-neutral benchmark runner, richer versioned intent definitions, complete option probabilities and frozen reviewed datasets. Preserve the existing UI as the comparison surface. Benchmark adapters should preserve model versions, usage and errors and must not execute bot branches.

Research only: no provider calls with customer data, training jobs, app changes, commits, deployment or production migration were performed.
