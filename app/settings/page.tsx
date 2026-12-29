'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  Sun,
  Type,
  FolderOpen,
  Trash2,
  Languages,
  Feather,
  Heart,
  History,
  PanelLeftClose,
  Sparkles,
  UserRound,
  ChevronDown,
  ChevronUp,
  ScrollText,
} from 'lucide-react'
import { saveDirHandle, getSavedDirName, clearSavedDir } from '@/lib/fsAccess'
import { useLang, setLangEverywhere } from '@/lib/useLang'
import type { Lang, StrKey } from '@/lib/i18n'
import { APP_NAME, APP_VERSION, APP_AUTHOR, APP_YEAR, DONATE_LINKS, APP_URL } from '@/lib/appinfo'
import AutosaveSetting from '@/components/AutosaveSetting'
import RecoverDialog from '@/components/RecoverDialog'
import CheckUpdatesButton from '@/components/CheckUpdatesButton'
import ContactForm from '@/components/ContactForm'
import ChangelogModal from '@/components/ChangelogModal'
import { CHANGELOG } from '@/lib/changelog'
import { UpdateSettingsCard, shouldRenderUpdateSettingsCard, useUpdate } from '@/components/UpdateProvider'
import QuoteStyleSetting from '@/components/QuoteStyleSetting'
import PaletteSetting from '@/components/PaletteSetting'
import DashSetting from '@/components/DashSetting'
import FontPicker from '@/components/FontPicker'
import CloudBackupSection from '@/components/CloudBackupSection'
import { useLicense } from '@/components/LicenseProvider'
import { isStatsOptIn, setStatsOptIn } from '@/lib/licenseClient'
import { usePlanStatus } from '@/lib/planStatus'
import RefundControl from '@/components/RefundControl'

const UI_FONTS: { key: string; labelKey: StrKey; stack: string }[] = [
  { key: 'system', labelKey: 'fontSystem', stack: '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif' },
  { key: 'georgia-ui', labelKey: 'fontGeorgiaUi', stack: 'Georgia, "Times New Roman", serif' },
  { key: 'verdana', labelKey: 'fontVerdana', stack: 'Verdana, Geneva, sans-serif' },
  { key: 'courier', labelKey: 'fontCourier', stack: '"Courier New", monospace' },
]

const WRITE_FONTS: { key: string; labelKey: StrKey; stack: string }[] = [
  { key: 'georgia', labelKey: 'fontGeorgia', stack: 'Georgia, "Times New Roman", serif' },
  { key: 'times', labelKey: 'fontTimes', stack: '"Times New Roman", Times, serif' },
  { key: 'pt-serif', labelKey: 'fontPtSerif', stack: '"PT Serif", Georgia, serif' },
  { key: 'courier', labelKey: 'fontCourier', stack: '"Courier New", monospace' },
  { key: 'verdana', labelKey: 'fontVerdana', stack: 'Verdana, Geneva, sans-serif' },
]

export default function SettingsPage() {
  const { lang, t } = useLang()
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const [uiFont, setUiFont] = useState('system')
  const [writeFont, setWriteFont] = useState('georgia')
  const [dirName, setDirName] = useState<string | null>(null)
  const upd = useUpdate()
  const [changelogOpen, setChangelogOpen] = useState(false)
  const [sbAuto, setSbAutoState] = useState('1')
  useEffect(() => {
    setSbAutoState(localStorage.getItem('wv-sb-auto') ?? '1')
  }, [])
  const setSbAuto = (v: '1' | '0') => {
    setSbAutoState(v)
    localStorage.setItem('wv-sb-auto', v)
  }

  useEffect(() => {
    setTheme((localStorage.getItem('wv-theme') as 'light' | 'dark') ?? 'light')
    setUiFont(localStorage.getItem('wv-font-ui-key') ?? 'system')
    setWriteFont(localStorage.getItem('wv-font-write-key') ?? 'georgia')
    setDirName(getSavedDirName())
  }, [])

  const switchLang = (next: Lang) => {
    setLangEverywhere(next)
    window.location.reload()
  }

  const applyTheme = (v: 'light' | 'dark') => {
    setTheme(v)
    localStorage.setItem('wv-theme', v)
    document.documentElement.dataset.theme = v
  }

  const applyUiFont = (key: string) => {
    const f = UI_FONTS.find((x) => x.key === key) ?? UI_FONTS[0]
    setUiFont(key)
    localStorage.setItem('wv-font-ui-key', key)
    localStorage.setItem('wv-font-ui', f.stack)
    document.documentElement.style.setProperty('--font-ui', f.stack)
  }

  const { state, open, refresh } = useLicense()
  const licenseKey = state.licenseKey
  const [recoverOpen, setRecoverOpen] = useState(false)
  const [recovered, setRecovered] = useState(false)
  const [keyOpen, setKeyOpen] = useState(false)
  const [statsOn, setStatsOn] = useState(true)
  useEffect(() => {
    setStatsOn(isStatsOptIn())
  }, [])
  // Принудительный опрос статуса при открытии настроек: секция лицензии должна
  // показать актуальный статус и ключ без ожидания focus/online-событий.
  useEffect(() => {
    void refresh()
  }, [refresh])
  const toggleStats = (v: boolean) => {
    setStatsOn(v)
    setStatsOptIn(v)
  }
  const plan = usePlanStatus()
  const licenseStatus = plan.view === 'open'
    ? t('licOpenBanner')
    : plan.view === 'pro'
      ? t('licStatusPro')
      : plan.view === 'trial'
        ? t('licStatusTrial', {
            d: String(
              state.trialEndsAt
                ? Math.max(0, Math.ceil((new Date(state.trialEndsAt).getTime() - Date.now()) / 86400000))
                : 0,
            ),
          })
        : t('licStatusFree')

  const applyWriteFont = (key: string) => {
    const f = WRITE_FONTS.find((x) => x.key === key) ?? WRITE_FONTS[0]
    setWriteFont(key)
    localStorage.setItem('wv-font-write-key', key)
    localStorage.setItem('wv-font-write', f.stack)
    document.documentElement.style.setProperty('--font-write', f.stack)
  }

  const pickFolder = async () => {
    const w = window as unknown as {
      showDirectoryPicker?: (o: { mode: string }) => Promise<FileSystemDirectoryHandle>
    }
    if (!w.showDirectoryPicker) {
      alert(t('setFolderUnsupported'))
      return
    }
    try {
      const handle = await w.showDirectoryPicker({ mode: 'readwrite' })
      await saveDirHandle(handle)
      setDirName(handle.name)
    } catch {
      /* отменено */
    }
  }

  return (
    <div className="page-wrap mx-auto px-8 py-10 anim-fade">
      <header className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight">{t('setTitle')}</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--soft)' }}>{t('setSub')}</p>
      </header>

      <div className="card p-4 mb-6 flex flex-wrap items-center gap-3">
        <UserRound size={16} style={{ color: 'var(--soft)' }} />
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-sm">{t('navProfile')}</div>
          <div className="text-xs" style={{ color: 'var(--soft)' }}>{t('pfHint')}</div>
        </div>
        <Link href="/profile" className="btn btn-ghost btn-sm">{t('pfOpen')}</Link>
      </div>

      <div className="set-label">{t('setGroupLook')}</div>
      <div className="card set-card mb-6">
        <div className="set-row">
          <Languages size={16} className="set-ico" />
          <div className="min-w-0">
            <div className="set-t">{t('setLang')}</div>
            <div className="set-h">{t('setLangHint')}</div>
          </div>
          <div className="set-ctl">
            <button
              type="button"
              className={`chip-btn ${lang === 'ru' ? 'chip-btn-active' : ''}`}
              onClick={() => switchLang('ru')}
            >
              Русский
            </button>
            <button
              type="button"
              className={`chip-btn ${lang === 'en' ? 'chip-btn-active' : ''}`}
              onClick={() => switchLang('en')}
            >
              English
            </button>
          </div>
        </div>
        <div className="set-row">
          <Sun size={16} className="set-ico" />
          <div className="min-w-0">
            <div className="set-t">{t('setTheme')}</div>
            <div className="set-h">{t('setThemeHint')}</div>
          </div>
          <div className="set-ctl">
            <button
              type="button"
              className={`chip-btn ${theme === 'light' ? 'chip-btn-active' : ''}`}
              onClick={() => applyTheme('light')}
            >
              {t('setLight')}
            </button>
            <button
              type="button"
              className={`chip-btn ${theme === 'dark' ? 'chip-btn-active' : ''}`}
              onClick={() => applyTheme('dark')}
            >
              {t('setDark')}
            </button>
          </div>
        </div>
        <div className="set-row">
          <PanelLeftClose size={16} className="set-ico" />
          <div className="min-w-0">
            <div className="set-t">{t('setSbAuto')}</div>
            <div className="set-h">{t('setSbAutoHint')}</div>
          </div>
          <div className="set-ctl">
            <button
              type="button"
              className={`chip-btn ${sbAuto === '1' ? 'chip-btn-active' : ''}`}
              onClick={() => setSbAuto('1')}
            >
              {t('setOn')}
            </button>
            <button
              type="button"
              className={`chip-btn ${sbAuto === '0' ? 'chip-btn-active' : ''}`}
              onClick={() => setSbAuto('0')}
            >
              {t('setOff')}
            </button>
          </div>
        </div>
        <div className="set-row">
          <Type size={16} className="set-ico" />
          <div className="min-w-0">
            <div className="set-t">{t('setFontUi')}</div>
          </div>
          <div className="set-ctl">
         <FontPicker
           value={uiFont}
           options={UI_FONTS.map((f) => ({ key: f.key, label: t(f.labelKey), stack: f.stack }))}
           onChange={applyUiFont}
         />
          </div>
        </div>
        <div className="set-row">
          <Feather size={16} className="set-ico" />
          <div className="min-w-0">
            <div className="set-t">{t('setFontWrite')}</div>
          </div>
          <div className="set-ctl">
            <FontPicker
              value={writeFont}
              options={WRITE_FONTS.map((f) => ({ key: f.key, label: t(f.labelKey), stack: f.stack }))}
              onChange={applyWriteFont}
            />
          </div>
        </div>
      </div>

      <div className="set-label">{t('setGroupWork')}</div>
      <div className="card set-card mb-6">
        <div className="set-row">
          <FolderOpen size={16} className="set-ico" />
          <div className="min-w-0">
            <div className="set-t">{t('setFolder')}</div>
            <div className="set-h">{t('setFolderHint')}</div>
          </div>
          <div className="set-ctl">
            {dirName && (
              <>
                <span className="chip">{dirName}</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={async () => {
                    await clearSavedDir()
                    setDirName(null)
                  }}
                >
                  <Trash2 size={13} /> {t('setFolderReset')}
                </button>
              </>
            )}
            <button type="button" className="btn btn-primary btn-sm" onClick={pickFolder}>
              <FolderOpen size={14} /> {t('setFolderPick')}
            </button>
          </div>
        </div>
      </div>

      <div className="set-label">{t('setGroupEditor')}</div>
      <div className="card set-card mb-6">
        <div className="set-block"><AutosaveSetting /></div>
        <div className="set-block"><QuoteStyleSetting /></div>
        <div className="set-block"><DashSetting /></div>
        <div className="set-block"><PaletteSetting /></div>
      </div>
      <div className="mb-6">
        <CloudBackupSection />
      </div>
      {(plan.view !== 'hidden' || process.env.NODE_ENV === 'development') && (
      <section className="card p-5 mb-6" data-lic-section="1">
        <h2 className="text-lg font-bold mb-4 flex items-center gap-2">
          <Sparkles size={16} /> {t('licSection')}
        </h2>
        <div className="text-sm mb-3" style={{ color: 'var(--soft)' }}>{licenseStatus}</div>
        <div className="mb-3">
          <button
            type="button"
            className="flex items-center gap-1 text-xs"
            style={{ color: 'var(--soft)' }}
            onClick={() => setKeyOpen((v) => !v)}
            data-key-toggle="1"
          >
            {t('licShowKey')}
            {keyOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
          {keyOpen && (
            licenseKey ? (
              <div className="flex flex-wrap items-center gap-2 mt-2" data-key-row="1">
                <span className="text-xs" style={{ color: 'var(--soft)' }}>{t('licKeyRow')}</span>
                <code className="chip text-xs" style={{ maxWidth: '100%', wordBreak: 'break-all', whiteSpace: 'normal' }}>
                  {licenseKey}
                </code>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    void navigator.clipboard.writeText(licenseKey)
                  }}
                >
                  {t('payCopy')}
                </button>
              </div>
            ) : (
              <div className="text-xs mt-2" style={{ color: 'var(--soft)' }} data-no-key="1">{t('licNoKey')}</div>
            )
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-ghost btn-sm" onClick={open}>
            <Sparkles size={13} /> {t('licDialogTitle')}
          </button>
          {!plan.isPro && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRecoverOpen(true)} data-recover-open="1">
              {t('licRecover')}
            </button>
          )}
          <label className="flex items-center gap-2 text-xs" style={{ color: 'var(--soft)' }}>
            <input type="checkbox" checked={statsOn} onChange={(e) => toggleStats(e.target.checked)} />
            {t('licStatsOptin')}
          </label>
          <a className="text-xs" href="/offer" style={{ color: 'var(--soft)' }} data-offer-link="1">
            {t('licOfferLink')}
          </a>
          <a className="text-xs" href="/features" style={{ color: 'var(--soft)' }} data-features-link="1">
            {t('navFeatures')}
          </a>
        </div>
        {recovered && (
          <div className="text-xs mt-2" style={{ color: '#2f6f4c' }} data-recovered="1">{t('licRecovered')}</div>
        )}
        <RefundControl activePro={plan.isPro} />
      </section>
      )}
      {recoverOpen && <RecoverDialog onClose={() => setRecoverOpen(false)} onRecovered={() => setRecovered(true)} />}

      <div className="set-label">{t('setGroupAbout')}</div>
      <div className="card set-card mb-6 p-4 space-y-3" data-about-card="1">
        {/* Строка 1: иконка + название + copyright + ссылка автора | бейдж версии */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <Feather size={16} className="set-ico mt-1" />
            <div className="min-w-0">
              <div className="set-t">{APP_NAME}</div>
              <div className="set-h">
                © {APP_YEAR} {APP_AUTHOR}. {t('aboutRights')}{' '}
                · {t('aboutAuthor')}:{' '}
                <a href={APP_URL} target="_blank" rel="noopener noreferrer" className="link-author">
                  {APP_AUTHOR}
                </a>
              </div>
            </div>
          </div>
          <span className="chip">{t('aboutVersion')} {APP_VERSION}</span>
        </div>

        {/* Строка 2: подпись слева | одна группа кнопок btn-sm в один ряд справа */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <History size={16} className="set-ico" />
            <div className="min-w-0">
              <div className="set-t">{t('setUpdatesRow')}</div>
              {(upd.status === 'checking' || upd.status === 'latest' || upd.status === 'dev') && (
                <div className="set-h" data-update-note={upd.status}>
                  {upd.status === 'checking' ? t('updChecking') : upd.status === 'latest' ? t('updLatest') : t('updDev')}
                </div>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 ml-auto" data-update-actions="1">
            <CheckUpdatesButton />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setChangelogOpen(true)}
              data-update-log="1"
            >
              <ScrollText size={14} /> {t('stChangelog')}
            </button>
          </div>
        </div>

        {/* Отдельная подкарточка ниже строки 2 — только при доступном обновлении / загрузке / ошибке */}
        {shouldRenderUpdateSettingsCard(upd.status) && <UpdateSettingsCard />}
      </div>

      <ChangelogModal open={changelogOpen} onClose={() => setChangelogOpen(false)} title={t('clTitle')} entries={CHANGELOG} />

      <div className="card set-card mb-6">
        <div className="set-block">
          <div className="set-t mb-2">{t('ctTitle')}</div>
          <ContactForm />
        </div>
        {state.kind !== 'pro' && (
        <div className="set-block">
          <div className="set-h mb-2">{t('aboutThanksHint')}</div>
          <div className="flex flex-wrap gap-2">
            {DONATE_LINKS.map((l) => (
              <a
                key={l.url}
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-ghost btn-sm"
              >
                <Heart size={13} /> {l.label}
              </a>
            ))}
          </div>
        </div>
        )}
      </div>
    </div>
  )
}