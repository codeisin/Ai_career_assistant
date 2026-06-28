const { GoogleGenAI } = require("@google/genai")
const { z } = require("zod")

const interviewReportSchema = z.object({
    title: z.string().min(1),
    matchScore: z.number().int().min(0).max(100),
    technicalQuestions: z.array(z.object({
        question: z.string().min(1),
        intention: z.string().min(1),
        answer: z.string().min(1)
    })).min(3),
    behavioralQuestions: z.array(z.object({
        question: z.string().min(1),
        intention: z.string().min(1),
        answer: z.string().min(1)
    })).min(3),
    skillGaps: z.array(z.object({
        skill: z.string().min(1),
        severity: z.enum([ "low", "medium", "high" ])
    })).min(1),
    preparationPlan: z.array(z.object({
        day: z.number().int().min(1),
        focus: z.string().min(1),
        tasks: z.array(z.string().min(1)).min(1)
    })).min(3)
})

function getAiClient() {
    const apiKey = process.env.GOOGLE_GENAI_API_KEY || process.env.GOOGLE_API_KEY

    if (!apiKey) {
        throw new Error("Missing Google GenAI API key.")
    }

    return new GoogleGenAI({ apiKey })
}

function stripCodeFence(text) {
    const value = (text || "").trim()
    if (!value.startsWith("```")) {
        return value
    }

    return value.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")
}

function escapePdfText(text) {
    return text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")
}

function wrapLine(line, maxLength) {
    const words = line.split(/\s+/).filter(Boolean)
    const lines = []
    let current = ""

    for (const word of words) {
        const next = current ? `${current} ${word}` : word

        if (next.length <= maxLength) {
            current = next
            continue
        }

        if (current) {
            lines.push(current)
        }
        current = word
    }

    if (current) {
        lines.push(current)
    }

    return lines.length ? lines : [ "" ]
}

function createPdfBuffer(text) {
    const pageWidth = 612
    const pageHeight = 792
    const margin = 50
    const lineHeight = 16
    const maxCharsPerLine = 90
    const maxLinesPerPage = Math.floor((pageHeight - (margin * 2)) / lineHeight)

    const lines = text
        .split(/\r?\n/)
        .flatMap((line) => wrapLine(line, maxCharsPerLine))

    const pages = []
    for (let i = 0; i < lines.length; i += maxLinesPerPage) {
        pages.push(lines.slice(i, i + maxLinesPerPage))
    }
    if (!pages.length) {
        pages.push([ "" ])
    }

    const objects = []
    const addObject = (content) => {
        objects.push(content)
        return objects.length
    }

    const fontId = addObject("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    const pageIds = []

    for (const pageLines of pages) {
        let y = pageHeight - margin
        const operators = [ "BT", "/F1 12 Tf" ]

        for (const line of pageLines) {
            operators.push(`1 0 0 1 ${margin} ${y} Tm (${escapePdfText(line)}) Tj`)
            y -= lineHeight
        }

        operators.push("ET")

        const stream = operators.join("\n")
        const contentId = addObject(`<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}\nendstream`)
        const pageId = addObject(`<< /Type /Page /Parent PAGES_ID 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`)
        pageIds.push(pageId)
    }

    const pagesId = addObject(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`)
    const catalogId = addObject(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`)

    for (const pageId of pageIds) {
        objects[pageId - 1] = objects[pageId - 1].replace("PAGES_ID", String(pagesId))
    }

    let pdf = "%PDF-1.4\n"
    const offsets = [ 0 ]

    objects.forEach((obj, idx) => {
        offsets.push(Buffer.byteLength(pdf, "utf8"))
        pdf += `${idx + 1} 0 obj\n${obj}\nendobj\n`
    })

    const xrefOffset = Buffer.byteLength(pdf, "utf8")
    pdf += `xref\n0 ${objects.length + 1}\n`
    pdf += "0000000000 65535 f \n"

    for (let i = 1; i < offsets.length; i++) {
        pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`
    }

    pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`

    return Buffer.from(pdf, "utf8")
}

async function generateInterviewReport({ resume, selfDescription, jobDescription }) {
    const ai = getAiClient()
    const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: `
Return only valid JSON with this exact shape:
{
  "title": string,
  "matchScore": number,
  "technicalQuestions": [{ "question": string, "intention": string, "answer": string }],
  "behavioralQuestions": [{ "question": string, "intention": string, "answer": string }],
  "skillGaps": [{ "skill": string, "severity": "low" | "medium" | "high" }],
  "preparationPlan": [{ "day": number, "focus": string, "tasks": string[] }]
}

Constraints:
- 5 technicalQuestions
- 5 behavioralQuestions
- 7 preparationPlan entries
- matchScore is an integer between 0 and 100

Candidate selfDescription:
${selfDescription}

Job description:
${jobDescription}

Resume:
${resume}
        `,
        config: {
            responseMimeType: "application/json",
            temperature: 0.4
        }
    })

    const parsed = JSON.parse(stripCodeFence(response.text))
    return interviewReportSchema.parse(parsed)
}

async function generateResumePdf({ resume, jobDescription, selfDescription }) {
    const ai = getAiClient()
    const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: `
Create an ATS-friendly resume in plain text using only the information provided.
Use this section order:
NAME
PROFESSIONAL SUMMARY
CORE SKILLS
PROFESSIONAL EXPERIENCE
PROJECTS
EDUCATION

Do not invent company names, dates, degrees, or certifications.

Candidate selfDescription:
${selfDescription}

Job description:
${jobDescription}

Resume:
${resume}
        `,
        config: { temperature: 0.3 }
    })

    return createPdfBuffer((response.text || "").trim())
}

module.exports = {
    generateInterviewReport,
    generateResumePdf
}
