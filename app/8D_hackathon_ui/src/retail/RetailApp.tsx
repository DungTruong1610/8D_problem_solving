import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Boxes, ClipboardList, Search, Store } from 'lucide-react'

type Incident = {
  id: string
  title: string
  category: string
  product: string
  sku: string
  lot: string
  location: string
  owner: string
  risk: string
  stage: number
  revision: number
  problem: string
  containment: string
  investigation: string
  correction: string
  verification: string
  prevention: string
  closure: string
  evidence: [string, string][]
}
type Review = {
  stage: number
  decision: string
  reviewer: string
  finding: string
  created_at: string
}

const steps = [
  'Lập nhóm',
  'Mô tả sự cố',
  'Khoanh vùng',
  'Tìm nguyên nhân',
  'Chọn biện pháp',
  'Kiểm chứng',
  'Ngăn tái diễn',
  'Đóng hồ sơ',
]
const phase = (c: Incident) =>
  c.stage === 9 ? 'Đã đóng' : 'D' + c.stage + ' · ' + steps[c.stage - 1]
const readRoute = () => decodeURI(window.location.hash.slice(1))
const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const r = await fetch('/api/retail/' + path, options)
  const data = await r.json()
  if (!r.ok) throw new Error(data.error || 'Không tải được dữ liệu.')
  return data as T
}

function Queue({ cases }: { cases: Incident[] }) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [status, setStatus] = useState('')
  const featured = cases.find((c) => c.id === 'CA-1039')
  const visible = cases.filter(
    (c) =>
      (!category || c.category === category) &&
      (!status || (status === 'closed') === (c.stage === 9)) &&
      fold([c.id, c.title, c.lot, c.product, c.location, c.sku].join(' ')).includes(
        fold(search.trim()),
      ),
  )
  return (
    <>
      <header className="heading">
        <div>
          <p className="eyebrow">Vận hành chuỗi bán lẻ</p>
          <h1>Hồ sơ sự cố</h1>
        </div>
        <span className="summary">
          {cases.filter((c) => c.stage < 9).length} đang xử lý ·{' '}
          {cases.filter((c) => c.stage === 9).length} đã đóng
        </span>
      </header>
      {featured && (
        <section className="feature">
          <div>
            <span className="eyebrow">Ca demo chính · {featured.id}</span>
            <h2>{featured.title}</h2>
            <p>{featured.problem}</p>
            <a className="primary" href={'#' + featured.id}>
              Mở hồ sơ điều tra <ArrowRight size={16} />
            </a>
          </div>
          <div className="lot">
            <Boxes size={30} />
            <span>Lô đang điều tra</span>
            <strong>{featured.lot}</strong>
            <span>{featured.location}</span>
          </div>
        </section>
      )}
      <section className="panel">
        <div className="paneltitle">
          <h2>Danh sách hồ sơ</h2>
          <span>{visible.length} hồ sơ</span>
        </div>
        <div className="filters">
          <label className="search">
            <Search size={17} />
            <input
              aria-label="Tìm hồ sơ"
              placeholder="Tìm mã ca, mã lô, sản phẩm…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <select
            aria-label="Nhóm vấn đề"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">Tất cả nhóm vấn đề</option>
            {[...new Set(cases.map((c) => c.category))].sort().map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select
            aria-label="Trạng thái"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">Mọi trạng thái</option>
            <option value="open">Đang xử lý</option>
            <option value="closed">Đã đóng</option>
          </select>
        </div>
        <div className="rows">
          {visible.map((c) => (
            <a key={c.id} className="row" href={'#' + c.id}>
              <span className="ref">{c.id}</span>
              <div>
                <strong>{c.title}</strong>
                <small>
                  {c.category} · {c.location}
                </small>
              </div>
              <span className={'tag ' + (c.stage === 9 ? 'done' : '')}>{phase(c)}</span>
              <ArrowRight size={16} />
            </a>
          ))}
        </div>
        {!visible.length && <p role="status">Không tìm thấy hồ sơ khớp với bộ lọc.</p>}
      </section>
    </>
  )
}

function CaseView({ incident: c, refresh }: { incident: Incident; refresh: () => Promise<void> }) {
  const [selected, select] = useState(Math.min(8, c.stage))
  const [reviews, setReviews] = useState<Review[]>([])
  const [name, setName] = useState('')
  const [finding, setFinding] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [historyError, setHistoryError] = useState('')
  useEffect(() => {
    let active = true
    request<Review[]>('cases/' + c.id + '/reviews')
      .then((data) => {
        if (active) {
          setReviews(data)
          setHistoryError('')
        }
      })
      .catch(() => {
        if (active) setHistoryError('Chưa tải được lịch sử đánh giá.')
      })
    return () => {
      active = false
    }
  }, [c.id, c.revision])
  const guidance = [
    c.owner + ' phụ trách phối hợp tại ' + c.location + '.',
    c.problem,
    c.containment,
    c.investigation,
    c.correction,
    c.verification,
    c.prevention,
    c.closure,
  ]
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const decision = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement)?.value
    if (!decision || busy) return
    setBusy(true)
    setMessage('')
    try {
      await request('cases/' + c.id + '/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          stage: c.stage,
          revision: c.revision,
          reviewer: name,
          finding,
        }),
      })
      setFinding('')
      await refresh()
      select(decision === 'approve' ? Math.min(8, c.stage + 1) : c.stage === 6 ? 5 : c.stage)
      setMessage('Đã ghi quyết định vào nhật ký.')
    } catch (error) {
      setMessage((error as Error).message)
      await refresh().catch(() => {})
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <a href="#" className="back">
        <ArrowLeft size={16} /> Danh sách hồ sơ
      </a>
      <header className="heading">
        <div>
          <p className="eyebrow">
            {c.id} · {c.category}
          </p>
          <h1>{c.title}</h1>
        </div>
        <span className="tag">{phase(c)}</span>
      </header>
      <section className="facts">
        <div>
          <small>Sản phẩm · SKU</small>
          <strong>{c.product}</strong>
          <span>{c.sku}</span>
        </div>
        <div>
          <small>Lô / phạm vi</small>
          <strong>{c.lot}</strong>
          <span>{c.location}</span>
        </div>
        <div>
          <small>Người phụ trách</small>
          <strong>{c.owner}</strong>
          <span>Mức ưu tiên {c.risk.toLowerCase()}</span>
        </div>
      </section>
      <div className="casegrid">
        <section className="panel workflow">
          <h2>Điều tra theo 8D</h2>
          <p>{c.problem}</p>
          <nav aria-label="Các bước 8D" className="steps">
            {steps.map((step, i) => (
              <button
                title={step}
                aria-label={'D' + (i + 1) + ' ' + step}
                aria-pressed={selected === i + 1}
                className={selected === i + 1 ? 'selected' : ''}
                key={step}
                onClick={() => select(i + 1)}
              >
                D{i + 1}
              </button>
            ))}
          </nav>
          <p className="eyebrow">
            {selected < c.stage
              ? 'Đã xác nhận'
              : selected === c.stage
                ? 'Đang xử lý'
                : 'Bước kế tiếp'}
          </p>
          <h3>
            D{selected} · {steps[selected - 1]}
          </h3>
          <p>{guidance[selected - 1]}</p>
          {selected === c.stage && (
            <form onSubmit={submit}>
              <label>
                Người đánh giá
                <input
                  value={name}
                  required
                  maxLength={100}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Tên người thực hiện"
                />
              </label>
              <label>
                Căn cứ quyết định
                <textarea
                  value={finding}
                  required
                  minLength={8}
                  maxLength={2000}
                  onChange={(e) => setFinding(e.target.value)}
                  placeholder={
                    selected === 6
                      ? 'Ghi kết quả đo, mốc đối chứng và kết luận đạt / không đạt…'
                      : 'Ghi nguồn bằng chứng và nhận xét của bạn…'
                  }
                />
              </label>
              <div className="actions">
                <button className="primary" disabled={busy} value="approve">
                  {selected === 8 ? 'Xác nhận đóng hồ sơ' : 'Xác nhận D' + selected}
                </button>
                <button disabled={busy} value="revise">
                  {selected === 6 ? 'Không đạt · quay lại D5' : 'Yêu cầu bổ sung'}
                </button>
              </div>
            </form>
          )}
          {message && <p role="status">{message}</p>}
        </section>
        <aside className="panel evidence">
          <h2>Bằng chứng mô phỏng</h2>
          {c.evidence.map(([source, detail]) => (
            <article key={source}>
              <strong>{source}</strong>
              <p>{detail}</p>
            </article>
          ))}
        </aside>
      </div>
      <section className="panel history">
        <h2>Nhật ký đánh giá</h2>
        {historyError ? (
          <p role="alert">{historyError}</p>
        ) : reviews.length ? (
          reviews.map((r, i) => (
            <article key={i}>
              <strong>
                D{r.stage} · {r.decision === 'approve' ? 'Xác nhận' : 'Yêu cầu bổ sung'} ·{' '}
                {r.reviewer}
              </strong>
              <p>{r.finding}</p>
              <small>
                {new Date(r.created_at.replace(' ', 'T') + 'Z').toLocaleString('vi-VN')}
              </small>
            </article>
          ))
        ) : (
          <p>Chưa có đánh giá mới kể từ khi khởi tạo dữ liệu demo.</p>
        )}
      </section>
    </>
  )
}

export default function RetailApp() {
  const [cases, setCases] = useState<Incident[]>([])
  const [route, setRoute] = useState(readRoute)
  const [error, setError] = useState('')
  async function refresh() {
    setCases(await request<Incident[]>('cases'))
    setError('')
  }
  useEffect(() => {
    refresh().catch((e) => setError(e.message))
    const change = () => {
      setRoute(readRoute())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  const incident = cases.find((c) => c.id === route)
  return (
    <>
      <div className="top">
        <div>
          <a href="#" className="brand">
            <Store size={21} />
            8D Retail Copilot
          </a>
          <span className="course">SE215 · Nhóm 07</span>
        </div>
      </div>
      <main>
        {error ? (
          <p role="alert">
            {error}{' '}
            <button onClick={() => refresh().catch((e) => setError(e.message))}>Tải lại</button>
          </p>
        ) : !cases.length ? (
          <p>Đang tải hồ sơ…</p>
        ) : !route ? (
          <Queue cases={cases} />
        ) : incident ? (
          <CaseView key={route} incident={incident} refresh={refresh} />
        ) : (
          <p>
            Không tìm thấy hồ sơ. <a href="#">Về danh sách</a>
          </p>
        )}
      </main>
      <footer>
        <ClipboardList size={15} /> Dữ liệu mô phỏng · SE215 Giao tiếp người–máy
      </footer>
    </>
  )
}
