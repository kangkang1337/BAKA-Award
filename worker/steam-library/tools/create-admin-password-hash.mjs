import { pbkdf2Sync, randomBytes } from 'node:crypto'
import { StringDecoder } from 'node:string_decoder'

const input = process.stdin
if (!input.isTTY || typeof input.setRawMode !== 'function') {
  process.stderr.write('Run this helper in an interactive local terminal.\n')
  process.exit(1)
}

function readHidden(prompt) {
  process.stdout.write(prompt)
  input.setRawMode(true)
  input.resume()
  const decoder = new StringDecoder('utf8')
  let value = ''
  return new Promise((resolve, reject) => {
    const finish = (error) => {
      input.setRawMode(false)
      input.pause()
      input.removeListener('data', onData)
      process.stdout.write('\n')
      error ? reject(error) : resolve(value)
    }
    const onData = (buffer) => {
      for (const byte of buffer) {
        if (byte === 3) return finish(new Error('cancelled'))
        if (byte === 13 || byte === 10) return finish()
        if (byte === 8 || byte === 127) {
          value = value.slice(0, -1)
          process.stdout.write('\b \b')
          continue
        }
      }
      const printable = decoder.write(buffer).replace(/[\r\n\x03\x08\x7f]/g, '')
      if (printable) {
        value += printable
        process.stdout.write('*'.repeat([...printable].length))
      }
    }
    input.on('data', onData)
  })
}

try {
  const password = await readHidden('管理密码（输入内容不会显示）：')
  if (typeof password !== 'string' || password.length < 16) throw new Error('Use a unique password with at least 16 characters.')
  const salt = randomBytes(16)
  const iterations = 100_000
  const digest = pbkdf2Sync(password, salt, iterations, 32, 'sha256')
  process.stdout.write(`ADMIN_PASSWORD_HASH=pbkdf2_sha256$${iterations}$${salt.toString('base64url')}$${digest.toString('base64url')}\n`)
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : 'Password hash generation failed.'}\n`)
  process.exitCode = 1
}
