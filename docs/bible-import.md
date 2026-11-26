# Importação de versículos (Almeida Revista e Atualizada)

Como capturar capítulos de `pesquisa.biblia.com.br` e completar o banco.
Script: `nextjs/scripts/import-bible-chapters.js`.
Leitura e validação das páginas: `nextjs/src/lib/bible-import/chapter.js` (com testes).

## Por que existe

O scraper original (`scrapy/webscraping.py`, Selenium, removido no commit `d26e5199`;
para consultar: `git show d26e5199~1:scrapy/webscraping.py`) salvava o que tivesse
carregado quando as tentativas de rolagem acabavam. Em Atos (28 capítulos),
2 Coríntios (13), Gálatas (6) e Filipenses 1–3, só os 10 primeiros versículos
foram salvos. Tito foi cadastrado com 2 capítulos, então Tito 3 nem foi capturado.
Os JSONs daquela época já estavam cortados, portanto não servem para restaurar o texto.

## Como a fonte funciona

- `https://pesquisa.biblia.com.br/pt-BR/RA/<livro>/<capítulo>`, HTML pronto do servidor
  (sem Selenium e sem token).
- **10 versículos por página.** As seguintes são `?page=N`, encontradas pelo link `rel="next"`.
- Cada versículo é um `li.versiculoTexto` com `data-capitulo` e `data-versiculo`.

O script segue todas as páginas e **falha** se não houver versículos, se faltar um número
na sequência, se um texto vier vazio, se a marcação mudar ou se a paginação voltar atrás.
Ele espera 1 s entre as requisições.

Limite: um capítulo cuja paginação perdesse o link `rel="next"` ainda pareceria completo.
Compare o total de cada capítulo com outra referência antes de aprovar.

## Uso (dentro de `nextjs/`)

```bash
# 1. Simulação: não grava no banco. Salva .bible-import/plan.json
node --env-file=.env scripts/import-bible-chapters.js at:1-28 2co:1-13 gl:1-6 fp:1-4 tt:1-3

# 2. Depois de revisar o resumo e o plano, grava exatamente o que está no arquivo
node --env-file=.env scripts/import-bible-chapters.js --apply .bible-import/plan.json
```

O `.env` local aponta para o banco de **produção**. Confira a linha `banco: ... | modo: ...`.

Antes de aplicar, o resumo deve mostrar **0 divergentes e 0 só no banco**. Inclua pelo menos
um capítulo que já exista de cada livro: o texto igual confirma que é a mesma tradução.

A gravação só **insere** o que falta (upsert com `$setOnInsert`). Documentos existentes mantêm
`_id` e texto, então os comentários continuam ligados a eles. Rodar duas vezes não duplica nada.
Se o livro tiver menos capítulos cadastrados que o plano, `books.chapters` é atualizado.

`.bible-import/` contém texto bíblico e está no `.gitignore`.

## Depois de gravar

1. **Cache do servidor:** os versículos ficam em cache por até 24 h (`MongoVerseRepository`).
2. **Offline:** incremente `CONTENT_VERSION_SALT` (`src/lib/offline/content-version.ts`) e faça o
   deploy **depois** que o cache expirar. Antes disso, um aparelho pode baixar o texto antigo
   e marcá-lo como atualizado.
3. **Áudio:** gere de novo a narração dos capítulos alterados (`docs/audio-generation.md`).

## Direitos de uso

A Almeida Revista e Atualizada pertence à Sociedade Bíblica do Brasil.
