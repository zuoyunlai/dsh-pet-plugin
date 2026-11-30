/**
 * $DSH_HOME 的统一解析（R7，2026-11-30 契约反哺）。
 *
 * 与 `@deepseek-ai/dsh-home-paths` 的公开优先级对齐：
 *   显式配置（launcher 入参） > $DSH_HOME > ~/.dsh
 * 插件拿不到 launcher 的「显式配置」入参，所以这里只能读环境变量与默认值；
 * 至少把 registry / tts 两处重复实现收敛成一处，并严格照抄宿主的空白值规则：
 * **只有全空白才算未设**，非空值原样使用（不 trim 路径本身）。
 *
 * 不直接依赖 @deepseek-ai/dsh-home-paths：那是宿主内包，本插件保持零运行时依赖。
 */
import { homedir } from 'node:os'
import { join } from 'node:path'

/** $DSH_HOME 根：空白环境变量视为未设，回落 ~/.dsh。 */
export function dshHomeDir(env = process.env) {
  const raw = env && typeof env.DSH_HOME === 'string' ? env.DSH_HOME : ''
  if (raw.trim().length > 0) return raw
  return join(homedir(), '.dsh')
}

/** 本插件的数据目录：$DSH_HOME/dsh-pet（用户宠物包 / voice.json / state.json / tts-cache）。 */
export function petDataDir(env = process.env) {
  return join(dshHomeDir(env), 'dsh-pet')
}
