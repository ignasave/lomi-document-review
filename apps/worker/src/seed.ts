import { join, resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { pool, transaction } from '@lomi/db/client'
import { documents, fixtureRoot, indexOrAbsent, readRecording } from './recording.js'
import { readPdfPages } from './read-pdf-pages.js'
import { validateEvidence } from './validate-evidence.js'
import { parseRecordedResponse } from './openai.js'
import { insertFields } from './run-attempt.js'

export async function seedDocuments(root = fixtureRoot, database = pool) {
  const index = await indexOrAbsent(root)
  const docs = await documents(root)
  const inputs = await Promise.all(
    docs.map(async (doc) => {
      const first = doc.versions.find((v) => v.version === 1)
      if (!first) throw new Error('Missing initial PDF for ' + doc.id)
      const pdf = await readFile(join(root, first.file))
      const capture = index && (await readRecording(index, doc.id, 1, pdf, root))
      const pages = capture ? await readPdfPages(pdf) : []
      const fields = capture
        ? validateEvidence(
            doc.type,
            pages,
            parseRecordedResponse(doc.type, capture.response, capture.promptVersion),
          )
        : []
      return { doc, pdf, capture, pages, fields }
    }),
  )
  await transaction(async (client) => {
    for (const { doc, pdf, capture, pages, fields } of inputs) {
      await client.query(
        'INSERT INTO documents (id,title,type) VALUES ($1,$2,$3) ON CONFLICT (id) DO NOTHING',
        [doc.id, doc.title, doc.type],
      )
      await client.query('SELECT id FROM documents WHERE id=$1 FOR UPDATE', [doc.id])
      const created = await client.query<{ id: string }>(
        'INSERT INTO document_versions(document_id,version_number,pdf) VALUES ($1,1,$2) ON CONFLICT (document_id,version_number) DO NOTHING RETURNING id',
        [doc.id, pdf],
      )
      if (!created.rowCount || !capture) continue
      const versionId = created.rows[0].id
      const usage = capture.response.usage as { input_tokens?: number; output_tokens?: number } | null
      const attempt = await client.query<{ id: string }>(
        `INSERT INTO extraction_attempts
        (version_id,cycle,ordinal,status,source,model,prompt,raw_response,duration_ms,input_tokens,output_tokens,finished_at)
        VALUES($1,1,1,'succeeded','recorded',$2,$3,$4,$5,$6,$7,now()) RETURNING id`,
        [
          versionId,
          capture.model,
          capture.request,
          capture.response,
          capture.durationMs,
          usage?.input_tokens,
          usage?.output_tokens,
        ],
      )
      await insertFields(client, versionId, doc.type, fields)
      await client.query(
        "UPDATE document_versions SET status='extracted',pages=$1,current_attempt_id=$2,attempts_used=1 WHERE id=$3",
        [pages, attempt.rows[0].id, versionId],
      )
    }
  }, database)
  return index ? 'recorded' : 'live'
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const source = await seedDocuments()
    console.log(
      source === 'recorded'
        ? 'Initialized v1 documents from verified recordings.'
        : 'Initialized v1 documents for live extraction.',
    )
  } finally {
    await pool.end()
  }
}
