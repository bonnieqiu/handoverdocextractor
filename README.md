# Handover Extractor for WhatsApp (Chrome Extension)

## What it does

When you’re on **WhatsApp Web**, this extension lets you enter a list of patient names and then:

- **Scans visible messages** in the currently open chat (auto‑scrolls up to load older ones).
- **Matches each name** (e.g. `Alan Cheng`, `Cheng, Alan, Alan`) against message bubbles.
- **Extracts the blurb** from the message that contains that patient’s handover.
- **Detects room/bed numbers** of the form `room-bed` (e.g. `621-01`, `732-01`, `7123-01`).
- **Keeps only the latest blurb per room** (if the same handover was sent twice, you see it once, using the most recent message).
- **Sorts output** by room number ascending, then bed number ascending.
- **Formats the handover** into a clean, multi-line block with bolded name and labels.
- Lets you **copy to clipboard with rich formatting** (`text/html`), so bold is preserved when pasting into Google Docs.

## Tech stack

- **Chrome Extension (Manifest V3)**
- **JavaScript** for DOM parsing and message scanning (`contentScript.js`, `popup.js`)
- **HTML/CSS** for the popup UI

## Install / Load (Developer Mode)

1. Open Chrome and go to `chrome://extensions`
2. Turn on **Developer mode** (top right)
3. Click **Load unpacked**
4. Select this folder:
  `/Users/bonnieqiu/alandoc/extension`

## Use

1. Open `https://web.whatsapp.com/`
2. Open the specific chat thread you want to scan
3. Click the **Handover Extractor** extension icon
4. In the popup, enter patient names separated by commas, for example:
  - `Alan Cheng, Bonnie Qiu`
  - `Cheng, Alan, Qiu, Bonnie`
  - `Alan, Mira`
  - `Alan, Bonnie`
  - `Qiu, Cheng`
5. Click **Scan Chat**
6. Review the formatted output
7. Click **Copy output**, then paste into your handover document (e.g. Google Docs)

## Output format

For each patient, the output is shaped like:

```text
**7123-01 Cheng, Alan (Dr. Smith)**
25M admitted for kidney stone, had surgery done on march, 8. uncomplicated, here for post-operative recovery
**PMHx:** ADHD, OCD, obesity
**Diet:** regular
**Drain:** foley catether
**Micro/Abx:** none
**DVTp:** none
**Plan:** see daily. Follow up on daily bloodwork, if he spikes a fever, start antibiotics. outpatient follow up with yanbo
```

- First line: **room-bed + name** in bold.
- Second line: age + short summary.
- Subsequent lines: bolded field labels (`PMHx`, `Diet`, `Drain`, `Micro/Abx`, `DVTp`, `Plan`) with the copied text.

Patients are always ordered by **room**, then **bed**, regardless of the order in WhatsApp or the order you type names.

## Notes / Limitations

- The extension can only see **messages currently in the DOM**. If you need older handovers, scroll up in WhatsApp Web so they load, then run **Scan Chat** again.
- It expects each patient blurb to include a **room-bed string** like `621-01` or `732-01`. Patients without a room‑bed in their blurb are ignored.
- WhatsApp Web’s HTML structure can change over time; if the scanner stops finding messages, the selectors in the extension may need to be updated.

## Standard blurb elements


| Term                            | Definition                                                                                                                                                |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Patient name**                | Full name of the patient as written in the WhatsApp blurb.                                                                                                |
| **Location**                    | Room and bed number in `room-bed` format (for example `621-01`, `732-02`, `7123-01`).                                                                     |
| **Staff physician**             | Most responsible physician / attending looking after the patient.                                                                                         |
| **Brief description**           | One‑line snapshot of age, gender, and reason for admission (E.g. “73M post RARP March 9 for prostate cancer”).                                            |
| **Surgery details**             | Operation performed, key intra‑op details, and surgery date.                                                                                              |
| **Complications status**        | Whether the post‑operative course has been uncomplicated or if there were issues to watch for.                                                            |
| **Reason for hospitalization**  | Why the patient is currently in hospital (post‑op recovery, medical workup, acute issue, etc.).                                                           |
| **PMHx (past medical history)** | Baseline health and comorbidities that matter for handover (HTN, DM, CAD, CKD, etc.).                                                                     |
| **Diet**                        | Current diet order (for example regular, DAT, NPO, clear fluids, tube feeds).                                                                             |
| **Drains**                      | Tubes and lines such as JP drains, chest tubes, Foley catheters, nephrostomy tubes, and where they are.                                                   |
| **Micro/antibiotics**           | Current or recent microbiology issues and antibiotic plan (for fever, UTI, post‑operative prophylaxis, etc.).                                             |
| **DVTp**                        | Venous thromboembolism prophylaxis status (E.g. none, LMWH, heparin, SCDs only, held for surgery).                                                        |
| **Plan**                        | Concrete actions and follow‑up items for the next 24 hours, including contingency instructions (E.g. “if fevers spike, start antibiotics; recheck labs”). |


