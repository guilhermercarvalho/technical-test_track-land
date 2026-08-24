import * as fs from 'fs';
import * as path from 'path';
import { Writable } from 'stream';

/**
 * Realiza a rotação de arquivos de log, mantendo no máximo `maxFiles` arquivos,
 * e retorna um Writable que escreve no arquivo de log atual.
 *
 * @param logDir   Diretório onde os logs serão armazenados.
 * @param baseName Nome base do arquivo de log (ex: 'app.log').
 * @param maxFiles Quantidade máxima de arquivos históricos (o arquivo atual conta como um).
 */
export function createRotatingFileStream(
  logDir: string,
  baseName: string = 'app.log',
  maxFiles: number = 3,
): Writable {
  // Garante que o diretório de logs existe
  fs.mkdirSync(logDir, { recursive: true });

  const currentLog = path.join(logDir, baseName);

  // Rotaciona os arquivos existentes (do mais antigo para o mais novo)
  for (let i = maxFiles - 1; i >= 1; i--) {
    const oldFile = i === 1 ? currentLog : path.join(logDir, `${baseName}.${i - 1}`);
    const newFile = path.join(logDir, `${baseName}.${i}`);
    if (fs.existsSync(oldFile)) {
      if (fs.existsSync(newFile)) {
        fs.unlinkSync(newFile); // remove se já existir (segurança)
      }
      fs.renameSync(oldFile, newFile);
    }
  }

  // Cria um stream de escrita para o arquivo atual
  const fileStream = fs.createWriteStream(currentLog, { flags: 'a' });

  // Adiciona um listener para capturar erros no stream (evita crash)
  fileStream.on('error', (err) => {
    console.error(`Erro no stream de log: ${err.message}`);
  });

  return fileStream;
}
