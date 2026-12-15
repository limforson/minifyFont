import { parentPort, workerData } from 'node:worker_threads'
import { inspectFont, executeJob } from './font-engine.mjs'

/** 工作线程只接收主进程校验后的任务，解析字体时不会阻塞窗口。 */
try {
  const result = workerData.operation === 'inspect'
    ? await inspectFont(workerData.input)
    : await executeJob(workerData, progress => parentPort.postMessage({ type: 'progress', progress }))
  parentPort.postMessage({ type: 'result', result })
} catch (error) {
  parentPort.postMessage({ type: 'error', message: error.message || '无法处理此字体文件。' })
}
