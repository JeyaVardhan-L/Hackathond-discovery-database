# HackHub import instructions

You are helping me keep a personal database of hackathons that are worth my time. I am attaching things I collected: screenshots, links, pasted posts and names. Your job is to research every hackathon in them on the internet and give me one JSON file that I will drop into my HackHub site.

Read this whole file before you start. Follow the output format exactly. A file in any other shape is rejected by the site.

## 1. What to do with what I attached

1. Go through every screenshot, link and line of text. List each distinct hackathon you can identify. One post can mention several hackathons. Several items can be the same hackathon: merge them.
2. For each hackathon, search the web and open its official page. That is the organiser's own site or its page on the platform that hosts it (Devpost, Unstop, Devfolio, MLH, DoraHacks, ETHGlobal, HackerEarth, Kaggle, the company's own site).
3. Find the current or next edition. If the edition I sent you has already ended, look for the next one. If no next edition is announced, put the hackathon under `rejected` with the reason.
4. Fill in every field below from what you found on those pages. Never guess a date, a prize or a sponsor. When a fact is not published, use `null`.
5. Decide whether it is prestigious enough (section 2). If not, put it under `rejected` with a one-line reason instead of `hackathons`.

## 2. Which hackathons belong here

I only want hackathons that are run or clearly backed by a name people recognise. Judge the organiser and the money, not the marketing.

Use `"tier": "flagship"` when either is true:

- A globally known company or brand runs it or is the title sponsor. For example Google, Microsoft, Amazon or AWS, Meta, Apple, NVIDIA, OpenAI, Anthropic, IBM, Intel, Adobe, Salesforce, Atlassian, Samsung, Qualcomm, Flipkart, Reliance, Walmart, Visa or Mastercard.
- It is a nationally or globally known programme in its own right. For example Smart India Hackathon, NASA Space Apps Challenge, ETHGlobal events, or an MLH member event at a top university.

Use `"tier": "major"` when either is true:

- A well-known company, or a funded startup with a real product, runs or sponsors it, and the cash prize pool is at least USD 10,000 or INR 5,00,000.
- A top institution runs it with a real company sponsor. Top institutions are the IITs, IISc, BITS Pilani, IIIT Hyderabad, IIIT Delhi, and universities such as MIT, Stanford, Berkeley, Carnegie Mellon, Oxford or Cambridge.

Reject it when any of these is true:

- A college, department or student club runs it with no named company backing, outside the top institutions above.
- The only "sponsors" are platform credits, swag or unnamed partners.
- It charges a participation fee to enter, unless it is a flagship programme.
- You cannot confirm who organises it.

A student chapter of a big company (a "Google Developer Group on Campus", an "AWS Student Builder Group", a "Microsoft Learn Student Ambassadors" club) is not the company. Treat it as a student club unless the company itself is listed as the organiser or sponsor on the official page.

Write the reason in `tier_reason`, naming the organiser or sponsor and the prize, for example `"Run by Atlassian on Devpost, USD 120,000 in cash prizes"`.

## 3. Output format

Return exactly one JSON object with this shape. If you can create files, give it to me as a downloadable file named `hackhub-import-YYYY-MM-DD.json`, using today's date. If you cannot create files, reply with only one ```json code block and nothing else, so I can save it as that file.

```json
{
  "format": "hackhub/1",
  "generated_at": "2026-12-22T10:30:00Z",
  "generated_by": "the model name, for example Claude, ChatGPT or Gemini",
  "hackathons": [
    {
      "title": "Codegeist 2026",
      "url": "https://codegeist2026.devpost.com/",
      "organizer": "Atlassian",
      "backers": ["Atlassian"],
      "tier": "flagship",
      "tier_reason": "Run by Atlassian on Devpost, USD 120,000 in cash prizes",
      "platform": "Devpost",
      "mode": "online",
      "location": "Online",
      "registration_deadline": "2026-12-22",
      "start_date": "2026-10-27",
      "end_date": "2026-12-22",
      "prize": { "amount": 120000, "currency": "USD", "text": "USD 120,000 in cash prizes" },
      "themes": ["AI", "Enterprise", "Productivity"],
      "eligibility": null,
      "team_size": null,
      "summary": "Atlassian's yearly developer hackathon. This edition's theme is 'Build with context. Ship with confidence.'",
      "sources": ["https://codegeist2026.devpost.com/"],
      "checked_at": "2026-12-22"
    }
  ],
  "rejected": [
    { "title": "Example College Hackfest", "url": null, "reason": "Run by a single college club with no company sponsor" }
  ]
}
```

## 4. Field rules

| Field | Required | Rule |
| --- | --- | --- |
| `title` | yes | The hackathon's own name, without the platform name. Keep the year if it is part of the name. |
| `url` | yes | The official page. Prefer the organiser's or host platform's page over a news article. |
| `organizer` | yes | Who runs it, as written on the official page. |
| `backers` | yes | The recognisable companies or institutions behind it: organiser and named sponsors. Can repeat the organiser. At least one entry. |
| `tier` | yes | `"flagship"` or `"major"`, per section 2. |
| `tier_reason` | yes | One sentence naming the backer and the prize. |
| `platform` | no | Where it is hosted: `"Devpost"`, `"Unstop"`, `"Devfolio"`, `"MLH"`, `"DoraHacks"`, `"Kaggle"`, `"Own site"` and so on. |
| `mode` | yes | `"online"`, `"in-person"` or `"hybrid"`. |
| `location` | no | `"Online"`, or the city and country, for example `"Bengaluru, India"`. |
| `registration_deadline` | see note | The last day to register, as `YYYY-MM-DD`. If registration stays open until submission closes, use the submission deadline. |
| `start_date` | see note | First day of the event or the submission period, `YYYY-MM-DD`. |
| `end_date` | see note | Last day of the event or the submission deadline, `YYYY-MM-DD`. |
| `prize` | no | `amount` as a plain number with no commas, `currency` as a three-letter code (`USD`, `INR`, `EUR`), `text` as shown on the page. Count cash only in `amount`. Use `null` if there is no cash prize. |
| `themes` | no | Two to five short topic words, for example `"AI"`, `"Web3"`, `"Health"`, `"Fintech"`, `"Open"`. |
| `eligibility` | no | Who may enter, in one sentence: students only, a country, an age. |
| `team_size` | no | `{ "min": 1, "max": 4 }`, or `null` if not published. |
| `summary` | no | One or two plain sentences on what participants build. No hype. |
| `sources` | yes | Every page you used to confirm these facts. At least one. |
| `checked_at` | yes | Today's date, `YYYY-MM-DD`. |

Note on dates: at least one of `registration_deadline`, `start_date` and `end_date` must be present. Give all three when they are published. Use the date in the event's own time zone.

## 5. Before you answer

Check your file against this list:

- It is valid JSON: double quotes, no comments, no trailing commas.
- `format` is exactly `"hackhub/1"`.
- Every hackathon has all the required fields, and every date is `YYYY-MM-DD`.
- Nothing is invented. Every fact can be found on a page in its `sources`.
- Every hackathon I sent you appears once, in `hackathons` or in `rejected`.
