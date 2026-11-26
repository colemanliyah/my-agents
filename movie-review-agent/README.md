# movie-review-agent

A review agent. It picks a movie and writes one-sentence reviews of it until it has two: a bad one that scores **0.00** and a good one that scores **1.00**. Every review goes through its one tool, `say_sentence`. The tool scores it with the [ml5.js sentiment model](https://docs.ml5js.org/#/reference/sentiment), from 0 (negative) to 1 (positive), and sends the score back to the agent. The agent decides when it has both and stops. While the model works on its next review, the page shows "Thinking...".

The model is **qwen3**, running locally with [Ollama](https://ollama.com). To use a different one, change `model` in `public/sketch.js`.

- `server.js`: It serves `public/` and passes chat requests from the sketch to Ollama.
- `public/sketch.js`: the agent loop, the tool and the page. The agent loop is in the sketch because the ml5.js sentiment model runs in the browser. The page lists each sentence with its score.
- `public/index.html`: loads p5.js, ml5.js and the sketch.

## Setup

```
npm install
ollama pull qwen3
```

## Run

```
node server.js
```

Open http://localhost:3005 and click **Write a bad review and a good review**. The button is off while the agent runs, so only one run happens at a time.

## Notes

- The agent decides when to stop. If it never gets both reviews, it stops after `maxSteps` (20).
- Why movies: ml5's sentiment model was trained on movie reviews. This agent started out writing about cheese, and the model scored most of those sentences near 0, even positive ones like "Cheese adds a rich flavor to any dish." (0.00). Cheese reviews didn't do much better. The model knows review words like "delightful" and "loves", not food words, so the agent now writes about what the model was trained on.
- No steps. Asking the agent to climb through 0.50 and 0.70 first didn't work, for cheese or for movies. ml5's score isn't how positive a review is: it's how confident the model is that the review is positive. The model is almost always sure one way or the other, so it scores near 0 or near 1, and 0.50 means "can't tell", not "medium positive". It also reacts to single words: "The film has its strengths and weaknesses, offering a mixed experience." scored 1.00.
