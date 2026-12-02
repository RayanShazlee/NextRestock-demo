# NextRestock demo

NextRestock helps a neighbourhood grocery shop keep track of what is on the shelf, what is in the godown, and what happened to cash after a sale. Start with [the shampoo walkthrough](https://nextrestock-demo.regaldelta2.chatgpt.site/#example/today), or [open the live demo](https://nextrestock-demo.regaldelta2.chatgpt.site/) to explore the counter. The examples open without an account.

## A three-minute shopkeeper walkthrough

| Action | What the practice shop shows |
| --- | --- |
| Start the shampoo example | An empty shelf and nine bottles in the godown. |
| Move three bottles to the shelf | Three on the shelf, six in the godown, nine still in stock. The transfer costs ₹0. |
| Sell two bottles at ₹70 each | The saved practice bill shows ₹140 collected and ₹100 cost of goods sold, leaving ₹40 gross margin before other expenses. One bottle remains on the shelf and six in the godown. |
| Review the next delivery | Five more sales are expected. The seven remaining bottles cover them, so the shopkeeper can refill from the godown and hold the supplier order. |

For a second example, open [Forecast demo](https://nextrestock-demo.regaldelta2.chatgpt.site/#showcase/forecast). Choose a product and compare the 3-day and 7-day sales forecasts with the dated bills behind them. The demo uses simulated grocery-shop data. A separate browser profile gives another interviewer fresh practice stock.

## Hosting and privacy

This repository contains the NextRestock 1.16.1 browser distribution in `docs/`, including the JavaScript, fonts and offline Python runtime delivered to each visitor. Each browser keeps its own shop data. The full development repository is private. GitHub Pages is an alternative host. To enable it, choose **Settings → Pages → Deploy from a branch**, select `main` and `/docs`, then save. After deployment, choose **Visit site** for the Pages URL.
