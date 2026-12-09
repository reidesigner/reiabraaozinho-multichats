const fs = require('fs');
const path = require('path');
const https = require('https');

const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
if (!TOKEN) throw new Error('Configure GH_TOKEN ou GITHUB_TOKEN para publicar a release.');
const OWNER = 'reidesigner';
const REPO = 'reiabraaozinho-multichats';
const targetVersion = (process.argv[2] || require('./package.json').version || '1.0.0').replace(/^v/i, '');
const TAG = `v${targetVersion}`;
const RELEASE_NAME = `ReiAbraaozinho MultiChats v${targetVersion}`;
const BODY = `Correcoes de estabilidade e reconexao automatica do chat em todas as plataformas.

- Heartbeat bidirecional (ping/pong) entre servidor local, overlay e painel, com reconexao automatica e recuperacao de mensagens perdidas.
- Isolamento de falhas no broadcast para que um cliente desconectado nao interrompa a entrega para o overlay.
- Twitch: deteccao de queda silenciosa com PING/PONG periodico, reconexao automatica e correcao de falso status "Conectado".
- Kick: watchdog de silencio no WebSocket, reconexao automatica em unsubscribe/disconnect do Centrifugo e renovacao proativa de token antes do TTL expirar.
- TikTok: reconexao direta em quedas no meio da live sem ficar preso em offline, deteccao de travamento em 60s e protecao contra eventos de conexoes antigas.
- YouTube: erros temporarios de rede nao derrubam mais a sessao ativa do LiveChat, permitindo recuperacao automatica sem rate limit.

Validacao: 32 testes automatizados e teste de integracao no Electron aprovados.
`;

function request(options, postData = null) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json = data ? JSON.parse(data) : {};
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(json);
          } else {
            reject(new Error(`HTTP ${res.statusCode}: ${JSON.stringify(json)}`));
          }
        } catch (e) {
          if (res.statusCode >= 200 && res.statusCode < 300) resolve(data);
          else reject(new Error(`HTTP ${res.statusCode}: ${data}`));
        }
      });
    });
    req.on('error', reject);
    if (postData) {
      if (Buffer.isBuffer(postData) || typeof postData === 'string') {
        req.write(postData);
      } else {
        req.write(JSON.stringify(postData));
      }
    }
    req.end();
  });
}

function uploadFile(uploadUrl, filePath, fileName) {
  return new Promise((resolve, reject) => {
    const stats = fs.statSync(filePath);
    const cleanUrl = uploadUrl.replace(/\{.*?\}/, '') + `?name=${encodeURIComponent(fileName)}`;
    const parsed = new URL(cleanUrl);

    console.log(`\n[Upload] Enviando ${fileName} (${(stats.size / 1024 / 1024).toFixed(2)} MB)...`);

    const options = {
      protocol: parsed.protocol,
      hostname: parsed.hostname,
      port: 443,
      path: parsed.pathname + parsed.search,
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${TOKEN}`,
        'User-Agent': 'ReiAbraaozinho-MultiChats-Uploader',
        'Content-Type': fileName.endsWith('.exe') ? 'application/vnd.microsoft.portable-executable' : 'application/octet-stream',
        'Content-Length': stats.size
      }
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          console.log(`[Upload] ✅ ${fileName} enviado com sucesso!`);
          resolve(data);
        } else {
          console.error(`[Upload] ❌ Erro ao enviar ${fileName}: HTTP ${res.statusCode}`);
          reject(new Error(`Upload failed ${res.statusCode}: ${data}`));
        }
      });
    });

    req.on('error', (err) => {
      console.error(`[Upload] ❌ Erro de rede em ${fileName}:`, err.message);
      reject(err);
    });

    const stream = fs.createReadStream(filePath);
    let uploadedBytes = 0;
    let lastProgress = -10;
    stream.on('data', chunk => {
      uploadedBytes += chunk.length;
      const pct = Math.floor((uploadedBytes / stats.size) * 100);
      if (pct < 100 && pct - lastProgress < 10) return;
      lastProgress = pct;
      process.stdout.write(`\r  Progresso: ${pct}% (${(uploadedBytes / 1024 / 1024).toFixed(1)} / ${(stats.size / 1024 / 1024).toFixed(1)} MB)`);
    });

    stream.pipe(req);
  });
}

async function main() {
  console.log('====================================================');
  console.log(`🚀 Iniciando publicação da Release ${TAG} em ${OWNER}/${REPO}...`);
  console.log('====================================================');

  const requiredFiles = [
    'latest.yml',
    `ReiAbraaozinho-MultiChats-Instalador-v${targetVersion}.exe.blockmap`,
    `ReiAbraaozinho-MultiChats-Instalador-v${targetVersion}.exe`,
    `ReiAbraaozinho-MultiChats-Portable-v${targetVersion}.exe`
  ];
  for (const file of requiredFiles) {
    if (!fs.existsSync(path.join(__dirname, 'dist', file))) throw new Error(`Arquivo obrigatorio ausente: ${file}`);
  }
  const manifest = fs.readFileSync(path.join(__dirname, 'dist', 'latest.yml'), 'utf8');
  if (!manifest.includes(`version: ${targetVersion}`)) throw new Error('latest.yml pertence a outra versao');

  // Check auth
  console.log('\n[1/3] Verificando autenticação no GitHub...');
  const user = await request({
    hostname: 'api.github.com',
    path: '/user',
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${TOKEN}`,
      'User-Agent': 'ReiAbraaozinho-MultiChats-Uploader',
      'Accept': 'application/vnd.github.v3+json'
    }
  });
  console.log(`[GitHub] Autenticado com sucesso como: @${user.login}`);

  // Create Release
  console.log(`\n[2/3] Criando a Release ${TAG} no repositório...`);
  let release;
  try {
    release = await request({
      hostname: 'api.github.com',
      path: `/repos/${OWNER}/${REPO}/releases`,
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${TOKEN}`,
        'User-Agent': 'ReiAbraaozinho-MultiChats-Uploader',
        'Accept': 'application/vnd.github.v3+json',
        'Content-Type': 'application/json'
      }
    }, {
      tag_name: TAG,
      target_commitish: 'main',
      name: RELEASE_NAME,
      body: BODY,
      draft: true,
      prerelease: false
    });
    console.log(`[Release] Release criada! ID: ${release.id}`);
  } catch (err) {
    if (err.message.includes('already_exists')) {
      console.log('[Release] Tag já existe. Buscando release existente...');
      release = await request({
        hostname: 'api.github.com',
        path: `/repos/${OWNER}/${REPO}/releases/tags/${TAG}`,
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${TOKEN}`,
          'User-Agent': 'ReiAbraaozinho-MultiChats-Uploader',
          'Accept': 'application/vnd.github.v3+json'
        }
      });
      console.log(`[Release] Release encontrada! ID: ${release.id}`);
    } else {
      throw err;
    }
  }

  if (!release.draft) throw new Error('A versao ja esta publicada; nao sera sobrescrita.');

  // Upload Assets
  console.log(`\n[3/3] Fazendo upload dos arquivos v${targetVersion} para a Release...`);
  const files = [
    'latest.yml',
    `ReiAbraaozinho-MultiChats-Instalador-v${targetVersion}.exe.blockmap`,
    `ReiAbraaozinho-MultiChats-Instalador-v${targetVersion}.exe`,
    `ReiAbraaozinho-MultiChats-Portable-v${targetVersion}.exe`
  ];

  for (const f of files) {
    let fullPath = path.join(__dirname, 'dist', f);
    if (!fs.existsSync(fullPath)) {
      fullPath = path.join(__dirname, 'ARQUIVOS_DO_GITHUB', f);
    }
    if (!fs.existsSync(fullPath)) {
      console.warn(`Arquivo não encontrado: ${f}`);
      throw new Error(`Arquivo obrigatorio ausente: ${f}`);
    }
    await uploadFile(release.upload_url, fullPath, f);
  }

  await request({
    hostname: 'api.github.com',
    path: `/repos/${OWNER}/${REPO}/releases/${release.id}`,
    method: 'PATCH',
    headers: {
      'Authorization': `Bearer ${TOKEN}`,
      'User-Agent': 'ReiAbraaozinho-MultiChats-Uploader',
      'Accept': 'application/vnd.github.v3+json',
      'Content-Type': 'application/json'
    }
  }, { draft: false });

  console.log('\n====================================================');
  console.log(`🎉 SUCESSO ABSOLUTO! Release ${TAG} publicada no GitHub!`);
  console.log(`🔗 Link oficial: https://github.com/${OWNER}/${REPO}/releases/tag/${TAG}`);
  console.log('====================================================\n');
}

main().catch(err => {
  console.error('\n❌ Erro durante o processo:', err.message);
  process.exit(1);
});
