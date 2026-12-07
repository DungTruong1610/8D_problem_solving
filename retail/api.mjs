import { openRetailStore } from './store.mjs'

export function retailApi() {
  function install(server) {
    const store = openRetailStore()
    server.httpServer?.once('close', store.close)
    server.middlewares.use('/api/retail', async (req, res) => {
      function json(status, value) {
        res.writeHead(status, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        })
        res.end(JSON.stringify(value))
      }
      try {
        const path = req.url.split('?')[0]
        if (req.method === 'GET' && path === '/cases') return json(200, store.list())
        const match = /^\/cases\/(CA-\d+)\/reviews$/.exec(path)
        if (!match || !store.list().some((c) => c.id === match[1]))
          return json(404, { error: 'Không tìm thấy hồ sơ.' })
        if (req.method === 'GET') return json(200, store.reviews(match[1]))
        if (req.method !== 'POST') return json(405, { error: 'Phương thức không hỗ trợ.' })
        if (!req.headers['content-type']?.startsWith('application/json'))
          return json(415, { error: 'Cần dữ liệu JSON.' })
        if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)
          return json(403, { error: 'Nguồn yêu cầu không hợp lệ.' })
        const chunks = []
        let size = 0
        for await (const chunk of req) {
          size += chunk.length
          if (size > 16000) return json(413, { error: 'Nội dung quá dài.' })
          chunks.push(chunk)
        }
        let input
        try {
          input = JSON.parse(Buffer.concat(chunks).toString())
        } catch {
          return json(400, { error: 'Nội dung JSON không hợp lệ.' })
        }
        store.review(match[1], input)
        json(200, { saved: true })
      } catch (error) {
        json(error.status || 500, {
          error: error.status ? error.message : 'Không thể truy cập cơ sở dữ liệu.',
        })
      }
    })
  }
  return { name: 'se215-retail-api', configureServer: install, configurePreviewServer: install }
}
