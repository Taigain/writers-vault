/*
 * Бутстрап внутреннего Next-сервера: спавнится вместо прямого server.js из main.cjs.
 * Watchdog: если родительский Electron-процесс умер (краш, force kill, завершение
 * Windows), сервер завершается сам — иначе он остаётся невидимым сиротой с именем
 * «Writer's Vault.exe», держит файлы в папке установки, и установщик решает,
 * что «приложение запущено».
 */
const parentPid = Number(process.env.WV_PARENT_PID || 0)
const script = process.env.WV_SERVER_SCRIPT

if (parentPid > 0) {
  const timer = setInterval(() => {
    try {
      process.kill(parentPid, 0)
    } catch (e) {
      // ESRCH — родителя нет: выходим. EPERM — процесс есть, но недоступен: живём.
      if (e && e.code === 'ESRCH') process.exit(0)
    }
  }, 1500)
  timer.unref()
}

if (!script) {
  console.error('[bootstrap] WV_SERVER_SCRIPT is not set')
  process.exit(1)
}
require(script)
