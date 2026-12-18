import { useEffect, useMemo, useRef, useState } from 'react';
import { saveCurrentMapState } from '../../services/siteStateService';

const CATEGORIAS = {
  popupTriggerTerreo: {
    aba: 'terreo',
    titulo: 'Botão invisível do pop-up no térreo',
    popup: false,
    botao: true,
  },
  popupTriggerPrimeiro: {
    aba: 'primeiro',
    titulo: 'Botão invisível do pop-up no 1º andar',
    popup: false,
    botao: true,
  },
  terreoSq: {
    aba: 'terreo',
    titulo: 'Quadradinho no mapa geral do térreo',
    popup: false,
    botao: false,
  },
  popupSq: {
    aba: 'terreo',
    titulo: 'Quadradinho dentro do pop-up',
    popup: true,
    botao: false,
  },
  popupBtn: {
    aba: 'terreo',
    titulo: 'Botão verde dentro do pop-up',
    popup: true,
    botao: true,
  },
  primSq: {
    aba: 'primeiro',
    titulo: 'Quadradinho no mapa do 1º andar',
    popup: false,
    botao: false,
  },
  primBtn: {
    aba: 'primeiro',
    titulo: 'Botão verde no mapa do 1º andar',
    popup: false,
    botao: true,
  },
  popupPrimeiroSq: {
    aba: 'primeiro',
    titulo: 'Quadradinho dentro do pop-up do 1º andar',
    popup: true,
    botao: false,
  },
  popupPrimeiroBtn: {
    aba: 'primeiro',
    titulo: 'Botão verde dentro do pop-up do 1º andar',
    popup: true,
    botao: true,
  },
};

const ORDEM = [
  'terreoSq',
  'popupSq',
  'popupBtn',
  'primSq',
  'primBtn',
  'popupPrimeiroSq',
  'popupPrimeiroBtn',
];

const DIAS = [
  'Domingo',
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
];

const NOMES_POPUPS = {
  cineteatro: 'Cine Teatro',
  biblioteca: 'Biblioteca',
  blocoAeB: 'Bloco A e B',
  blocoCeD: 'Bloco C e D',
  refeitorio: 'Refeitório',
  quadra: 'Quadra e piscina',
  hall: 'Hall',
  cantina: 'Cantina',
};

function normalizar(valor) {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function chaveSalaNome(valor) {
  const chave = normalizar(valor)
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ');
  if (chave === 'napne' || chave === 'aee napne') return 'aee/napne';
  return chave;
}

function lerArmazenamento(chave, padrao) {
  try {
    return JSON.parse(localStorage.getItem(chave) || 'null') ?? padrao;
  } catch {
    return padrao;
  }
}

function nomePopup(id) {
  const identificador = String(id || '').replace(/^.*\//, '').replace(/\.png$/i, '');

  if (NOMES_POPUPS[identificador]) {
    return NOMES_POPUPS[identificador];
  }

  const personalizados = lerArmazenamento('ifm-admin-map-elements', {}).popup || [];
  const encontrado = personalizados.find((item) => item?.id === id);

  return encontrado?.nome || identificador;
}

function andarPopup(id) {
  const personalizados = lerArmazenamento('ifm-admin-map-elements', {}).popup || [];
  const encontrado = personalizados.find((item) => item?.id === id);

  return encontrado?.andar || 'terreo';
}

function montarSalas(source) {
  if (!source) return [];

  const mapa = new Map();

  // A lista pública define quais salas podem ter cadastro.
  const listaOficial = Array.isArray(source.listaPesquisa)
    ? source.listaPesquisa
    : [];

  const usarListaOficial = listaOficial.length > 0;

  // Usa uma chave canônica para não distinguir maiúsculas, acentos ou espaços.
  const chaveSala = chaveSalaNome;

  function obter(nome) {
    const texto = String(nome || '').trim();
    const chave = chaveSala(texto);

    if (!chave) return null;

    if (!mapa.has(chave)) {
      // Quando a lista oficial está disponível, nenhuma outra
      // fonte pode criar cadastros fora dela.
      // A Escada é a única exceção à lista pública:
      // ela possui elementos gráficos nos dois andares.
      if (usarListaOficial && chave !== chaveSala('Escada')) return null;

      mapa.set(chave, {
        nome: texto,
        dados: {},
        geo: Object.fromEntries(ORDEM.map((categoria) => [categoria, []])),
      });
    }

    return mapa.get(chave);
  }

  // Primeiro cria diretamente os cadastros oficiais.
  // A função obter() ficará restrita a localizar esses cadastros.
  listaOficial.forEach((item) => {
    const texto = String(
      typeof item === 'string' ? item : item?.nome || ''
    ).trim();

    const chave = chaveSala(texto);

    if (!chave || mapa.has(chave)) return;

    mapa.set(chave, {
      nome: texto,
      dados: {},
      geo: Object.fromEntries(ORDEM.map((categoria) => [categoria, []])),
    });
  });

  // Salas criadas pelo administrador neste dispositivo também entram na lista.
  const registrosLocais = lerArmazenamento('ifm-admin-room-overrides', {});
  Object.entries(registrosLocais).forEach(([chave, registro]) => {
    if (!registro?._created || registro._deleted) return;
    const texto = String(registro.nome || registro.nomeBotao || chave).trim();
    const normalizado = chaveSala(texto);
    if (!normalizado || mapa.has(normalizado)) return;
    mapa.set(normalizado, {
      nome: texto,
      dados: registro,
      geo: Object.fromEntries(ORDEM.map((categoria) => [categoria, []])),
    });
  });

  // Depois associa os dados já existentes aos cadastros oficiais.
  Object.entries(source.dadosSalas || {}).forEach(([nome, dados]) => {
    const sala = obter(nome);
    if (sala) sala.dados = dados || {};
  });

  function adicionar(lista, categoria, popup = '') {
    if (!Array.isArray(lista)) return;

    lista.forEach((item) => {
      if (!item || item.cor === 'escura') return;

      const sala = obter(item.pesquisa || item.nome);
      if (!sala) return;

      // Cada quadradinho continua sendo preservado.
      // Vários quadradinhos podem pertencer ao mesmo cadastro.
      sala.geo[categoria].push({
        popup: popup || '',
        x: item.x,
        y: item.y,
        w: item.w,
        h: item.h,
        fs: item.fs,
        ...(item.semBorda ? { semBorda: [].concat(item.semBorda) } : {}),
        ...(item.cor ? { cor: item.cor } : {}),
      });
    });
  }

  adicionar(source.salasTerreo, 'terreoSq');
  adicionar(source.salasPrimeiroAndar, 'primSq');
  adicionar(source.botoesPrimeiroAndar, 'primBtn');

  const popupsExcluidos = lerArmazenamento('ifm-admin-popup-deleted', {});

  Object.entries(source.quadradinhosDosPopups || {}).forEach(([popup, lista]) => {
    if (!popupsExcluidos[popup]) adicionar(lista, 'popupSq', popup);
  });

  Object.entries(source.botoesDosPopups || {}).forEach(([popup, lista]) => {
    if (!popupsExcluidos[popup]) adicionar(lista, 'popupBtn', popup);
  });

  // Mantém as posições salvas nos dados das salas.
  mapa.forEach((sala) => {
    const posicoes = sala.dados?.posicoes;

    if (posicoes) {
      ORDEM.forEach((categoria) => {
        if (Array.isArray(posicoes[categoria])) {
          sala.geo[categoria] = posicoes[categoria].map((item) => ({ ...item }));
        }
      });
    }
  });

  // Um cadastro ativo sempre prevalece sobre marcadores antigos de exclusão
  // que tenham a mesma chave normalizada (ex.: "Escada" e "escada").
  const overrides = lerArmazenamento('ifm-admin-room-overrides', {});
  const chavesComCadastroAtivo = new Set(
    Object.entries(overrides || {})
      .filter(([, dados]) => dados && !dados._deleted)
      .map(([nome, dados]) => chaveSala(dados.nome || nome)),
  );

  Object.entries(overrides || {}).forEach(([nome, dados]) => {
    const sala = obter(nome);
    if (!sala || !dados) return;

    const chave = chaveSala(dados.nome || nome);
    if (dados._deleted) {
      if (!chavesComCadastroAtivo.has(chave)) sala._deleted = true;
      return;
    }

    delete sala._deleted;
    sala.dados = { ...sala.dados, ...dados };

    if (dados.posicoes) {
      ORDEM.forEach((categoria) => {
        if (Array.isArray(dados.posicoes[categoria])) {
          sala.geo[categoria] = dados.posicoes[categoria].map((item) => ({ ...item }));
        }
      });
    }
  });

  const nomesPrimeiroAndar = new Set([
    ...(source.salasPrimeiroAndar || []),
    ...(source.botoesPrimeiroAndar || []),
  ].filter(Boolean).map((item) => chaveSala(item.pesquisa || item.nome)));

  return [...mapa.values()]
    .filter((sala) => !sala._deleted)
    .map((sala) => ({
      ...sala,
      andares: [
        ...new Set([
          ...ORDEM.filter((categoria) => sala.geo[categoria].length)
            .map((categoria) => CATEGORIAS[categoria].aba),
          ...(nomesPrimeiroAndar.has(chaveSala(sala.nome)) ? ['primeiro'] : []),
        ]),
      ],
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
function modeloDaSala(sala) {
  const dados = sala.dados || {};
  const cursos = Array.isArray(dados.cursos) ? dados.cursos : [];

  return {
    nome: dados.nomeBotao || sala.nome,
    local: dados.local || '',
    descricao: dados.descricao || '',
    equipamentos: dados.equipamentos || '',
    observacao: dados.observacoes || dados.observacao || '',
    horarios: cursos.length
      ? {
          tipo: 'cursos',
          linhas: [],
          cursos: cursos.map((curso) => ({
            nome: curso.nome || '',
            linhas: Object.entries(curso.horarios || {}).map(([k, v]) => ({
              k,
              v: String(v),
            })),
          })),
        }
      : {
          tipo: 'geral',
          linhas: Object.entries(dados.horarios || {}).map(([k, v]) => ({
            k,
            v: String(v),
          })),
          cursos: [],
        },
    geo: Object.fromEntries(
      ORDEM.map((categoria) => [
        categoria,
        (sala.geo[categoria] || []).map((item) => ({ ...item })),
      ]),
    ),
  };
}

function novoElemento(categoria) {
  const config = CATEGORIAS[categoria];
  const popup = config.popup
    ? Object.keys(lerArmazenamento('ifm-admin-map-elements', {}))
        .length >= 0
      ? ''
      : ''
    : '';

  return config.botao
    ? { x: 50, y: 50, w: 10, h: 4, fs: config.popup ? 12 : 2, popup }
    : { x: 0, y: 0, w: 10, h: 10, popup };
}

function Campo({ titulo, valor, onChange, tipo = 'text', placeholder, linhas, className = '' }) {
  return (
    <label className={`ifm-campo ${className}`.trim()}>
      <span>{titulo}</span>
      {linhas ? (
        <textarea
          rows={linhas}
          value={valor ?? ''}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          type={tipo}
          step={tipo === 'number' ? 'any' : undefined}
          value={valor ?? ''}
          placeholder={placeholder}
          onChange={(event) => onChange(
            tipo === 'number' && event.target.value !== ''
              ? Number(event.target.value)
              : event.target.value,
          )}
        />
      )}
    </label>
  );
}


// Proporções reais dos oito pop-ups originais do térreo.
// A fonte legada mantém esses dados internamente, por isso
// o React precisa ter este fallback local.
const PROPORCOES_POPUPS_ORIGINAIS = {
  'imagens/biblioteca.png': '75 / 150',
  'imagens/quadra.png': '1254 / 552',
  'imagens/cineteatro.png': '1059 / 1120',
  'imagens/hall.png': '376 / 534',
  'imagens/cantina.png': '250 / 498',
  'imagens/refeitorio.png': '307 / 330',
  'imagens/blocoAeB.png': '460 / 1091',
  'imagens/blocoCeD.png': '435 / 915',
};

function MiniMap({ source, categoria, item, lista, indice, nomeSala, proporcaoPersonalizada = null, maxLarguraPersonalizada = null, alturaMaximaPersonalizada = null, escalaConteudoX = 1, escalaConteudoY = 1, origemConteudo = 'center center' }) {
  const config = CATEGORIAS[categoria] || {
    aba: item.andar || 'terreo',
    popup: Boolean(item.popup),
    botao: false,
  };
  const popup = config.popup ? item.popup : '';
  const andar = config.aba;
  const dados = source || {};
  const chaveSala = normalizar(nomeSala);

  const elementosSalvos = lerArmazenamento('ifm-admin-map-elements', {});
  const overrides = lerArmazenamento('ifm-admin-room-overrides', {});
  const escalasPopups = lerArmazenamento('ifm-admin-popup-scales', {});

  const nomeChave = (objeto) =>
    normalizar(objeto?.pesquisa || objeto?.nome);

  const fora = (objeto, chave) =>
    Boolean(chave && nomeChave(objeto) === chave);

  const corredores = [];
  const paredes = [];

  function adicionarCorredores(array, andarElemento, prefixo, popupElemento = '') {
    (array || []).forEach((objeto, i) => {
      if (!objeto || objeto.cor !== 'escura') return;

      const horizontal = Number(objeto.w) >= Number(objeto.h);

      corredores.push({
        id: `corredor-original-${prefixo}-${i}`,
        andar: andarElemento,
        popup: popupElemento,
        x: Number(objeto.x) || 0,
        y: Number(objeto.y) || 0,
        comprimento: Number(horizontal ? objeto.w : objeto.h) || 1,
        espessura: Number(horizontal ? objeto.h : objeto.w) || 1.2,
        direcao: horizontal ? 'h' : 'v',
      });
    });
  }

  adicionarCorredores(dados.salasTerreo, 'terreo', 'terreo');
  adicionarCorredores(dados.salasPrimeiroAndar, 'primeiro', 'primeiro');

  Object.keys(dados.quadradinhosDosPopups || {}).forEach((idPopup) => {
    adicionarCorredores(
      dados.quadradinhosDosPopups[idPopup],
      'terreo',
      `popup-${idPopup}`,
      idPopup,
    );
  });

  (dados.paredesTerreo || []).forEach((objeto, i) => {
    paredes.push({
      ...objeto,
      id: `parede-original-terreo-${i}`,
      andar: 'terreo',
    });
  });

  (dados.paredesPrimeiroAndar || []).forEach((objeto, i) => {
    paredes.push({
      ...objeto,
      id: `parede-original-primeiro-${i}`,
      andar: 'primeiro',
    });
  });

  Object.keys(dados.paredesDosPopups || {}).forEach((idPopup) => {
    (dados.paredesDosPopups[idPopup] || []).forEach((objeto, i) => {
      paredes.push({
        ...objeto,
        id: `parede-original-popup-${idPopup}-${i}`,
        andar: 'terreo',
        popup: idPopup,
      });
    });
  });

  function juntarElementos(tipo, base) {
    const mapa = new Map(base.map((objeto) => [objeto.id, objeto]));

    (elementosSalvos[tipo] || []).forEach((objeto) => {
      if (objeto?.id) {
        mapa.set(objeto.id, {
          ...(mapa.get(objeto.id) || {}),
          ...objeto,
        });
      }
    });

    return [...mapa.values()].filter((objeto) => !objeto._deleted);
  }

  const corredoresSalvos = juntarElementos('corredor', corredores);
  const paredesSalvas = juntarElementos('parede', paredes);

  const contexto = {
    corredores: [],
    salas: [],
    paredes: [],
    botoes: [],
  };

  if (popup) {
    (dados.quadradinhosDosPopups?.[popup] || []).forEach((objeto) => {
      if (
        objeto &&
        objeto.cor !== 'escura' &&
        !fora(objeto, config.botao ? '' : chaveSala)
      ) {
        contexto.salas.push(objeto);
      }
    });

    contexto.botoes = (dados.botoesDosPopups?.[popup] || [])
      .filter((objeto) => objeto && !fora(objeto, config.botao ? chaveSala : ''));

    const categoriasPopup = [
      'popupSq',
      'popupBtn',
      'popupPrimeiroSq',
      'popupPrimeiroBtn',
    ];

    Object.values(overrides).forEach((sala) => {
      const posicoes = sala?.posicoes || {};

      categoriasPopup.forEach((cat) => {
        (posicoes[cat] || []).forEach((posicao) => {
          if (!posicao || posicao.popup !== popup) return;

          const objeto = {
            x: posicao.x,
            y: posicao.y,
            w: posicao.w,
            h: posicao.h,
            nome: sala.nomeBotao || sala.nome || '',
            cor: 'clara',
          };

          if (cat.toLowerCase().includes('btn')) {
            contexto.botoes.push(objeto);
          } else if (!fora(objeto, chaveSala)) {
            contexto.salas.push(objeto);
          }
        });
      });
    });
  } else {
    const salasDoAndar = andar === 'primeiro'
      ? dados.salasPrimeiroAndar
      : dados.salasTerreo;

    (salasDoAndar || []).forEach((objeto) => {
      if (objeto && objeto.cor !== 'escura' && !fora(objeto, config.botao ? '' : chaveSala)) {
        contexto.salas.push(objeto);
      }
    });

    if (andar === 'primeiro') {
      contexto.botoes = (dados.botoesPrimeiroAndar || [])
        .filter((objeto) => objeto && !fora(objeto, config.botao ? chaveSala : ''));
    }
  }

  contexto.corredores = corredoresSalvos
    .filter((objeto) =>
      popup
        ? objeto.popup === popup
        : objeto.andar === andar && !objeto.popup
    )
    .map((objeto) => {
      const espessura = Number.isFinite(objeto.espessura)
        ? objeto.espessura
        : 1.2;

      return objeto.direcao === 'h'
        ? { x: objeto.x, y: objeto.y, w: objeto.comprimento, h: espessura }
        : { x: objeto.x, y: objeto.y, w: espessura, h: objeto.comprimento };
    });

  contexto.paredes = paredesSalvas
    .filter((objeto) =>
      popup
        ? objeto.popup === popup
        : objeto.andar === andar && !objeto.popup
    )
    .map((objeto) =>
      objeto.direcao === 'h'
        ? { x: objeto.x, y: objeto.y, w: objeto.comprimento, h: 0, dir: 'h' }
        : { x: objeto.x, y: objeto.y, w: 0, h: objeto.comprimento, dir: 'v' }
    );

  const alvos = lista
    .filter((objeto) => !config.popup || objeto.popup === item.popup)
    .map((objeto) => ({
      x: objeto.x,
      y: objeto.y,
      w: objeto.w,
      h: objeto.h,
      cor: objeto.cor,
      centro: config.botao,
      direcao: objeto.direcao,
      principal: objeto === item || (
        lista.indexOf(objeto) === indice &&
        (!config.popup || objeto.popup === item.popup)
      ),
      semBorda: config.botao ? undefined : objeto.semBorda,
    }));

  let proporcao;

  if (popup && Array.isArray(proporcaoPersonalizada) && proporcaoPersonalizada.length === 2 && proporcaoPersonalizada.every((valor) => Number.isFinite(Number(valor)) && Number(valor) > 0)) {
    proporcao = proporcaoPersonalizada.map(Number);
  } else if (popup) {
    const registro = (elementosSalvos.popup || [])
      .find((objeto) => objeto?.id === popup);

    const escalaSalva = escalasPopups?.[popup] || {};
    const larguraEscala = Number(escalaSalva.widthPx);
    const alturaEscala = Number(escalaSalva.heightPx);

    if (registro) {
      proporcao = [
        Math.max(1, (Number(registro.largura) || 320) - 28),
        Math.max(1, (Number(registro.altura) || 320) - 28),
      ];
    } else if (
      Number.isFinite(larguraEscala) &&
      Number.isFinite(alturaEscala) &&
      larguraEscala > 0 &&
      alturaEscala > 0
    ) {
      proporcao = [larguraEscala, alturaEscala];
    } else {
      const texto =
  dados.proporcaoRecortes?.[popup] ||
  PROPORCOES_POPUPS_ORIGINAIS[popup];
      const correspondencia = texto &&
        /([\d.]+)\s*\/\s*([\d.]+)/.exec(texto);

      const larguraOriginal = correspondencia
        ? Number(correspondencia[1])
        : 0;
      const alturaOriginal = correspondencia
        ? Number(correspondencia[2])
        : 0;

      proporcao = (
        Number.isFinite(larguraOriginal) &&
        Number.isFinite(alturaOriginal) &&
        larguraOriginal > 0 &&
        alturaOriginal > 0
      )
        ? [larguraOriginal, alturaOriginal]
        : [1, 1];
    }
  } else {
    proporcao = andar === 'primeiro' ? [3375, 6000] : [2047, 2400];
  }

  const [larguraOriginal, alturaOriginal] = proporcao;
  const limiteQuadradinhoTerreo = categoria === 'terreoSq';
  const limiteAmpliado = categoria === 'popupSq' || categoria === 'elementCorridor' || categoria === 'elementWall';
  const limitePrimeiroAndar = andar === 'primeiro';
  const miniMapaPrincipalPrimeiroAndar = categoria === 'primSq' || categoria === 'primBtn';
  const maxLargura = Math.min(
    Number(maxLarguraPersonalizada) > 0 ? Number(maxLarguraPersonalizada) : limiteQuadradinhoTerreo ? 630 : limiteAmpliado ? 700 : miniMapaPrincipalPrimeiroAndar ? 385 : limitePrimeiroAndar ? 350 : 280,
    Math.max(160, (typeof window !== 'undefined' ? window.innerWidth : 360) - 80),
  );
  const alturaMaxima = Number(alturaMaximaPersonalizada) > 0
    ? Number(alturaMaximaPersonalizada)
    : limiteQuadradinhoTerreo ? 738 : limiteAmpliado ? 820 : miniMapaPrincipalPrimeiroAndar ? 682 : limitePrimeiroAndar ? 620 : 330;
  const fator = Math.min(maxLargura / larguraOriginal, alturaMaxima / alturaOriginal);
  const largura = Math.round(larguraOriginal * fator);
  const altura = Math.round(alturaOriginal * fator);

  const numero = (valor) =>
    Number.isFinite(parseFloat(valor)) ? parseFloat(valor) : 0;

  const titulo = popup
    ? `Pop-up: ${nomePopup(popup)}`
    : andar === 'primeiro'
      ? 'Mapa do 1º andar'
      : 'Mapa do térreo';

  const descricao = `${config.botao ? 'centro em' : 'canto superior esquerdo em'} X ${numero(item.x)}%, Y ${numero(item.y)}%; largura ${numero(item.w)}%, altura ${numero(item.h)}%`;

  function desenhar(classe, objeto, centro = false, chave = '') {
    const estilos = {
      left: `${numero(objeto.x)}%`,
      top: `${numero(objeto.y)}%`,
      width: `${numero(objeto.w)}%`,
      height: `${numero(objeto.h)}%`,
    };

    if (centro) estilos.transform = 'translate(-50%, -50%)';

    const bordas = {
      cima: 'borderTop',
      direita: 'borderRight',
      baixo: 'borderBottom',
      esquerda: 'borderLeft',
    };

    (objeto.semBorda || []).forEach((lado) => {
      if (bordas[lado]) estilos[bordas[lado]] = 'none';
    });

    return (
      <i
        key={chave}
        className={classe}
        style={estilos}
      />
    );
  }

  return (
    <div className="ifm-prev-caixa">
      <div
        className="ifm-mm"
        style={{ width: `${largura}px`, aspectRatio: `${larguraOriginal} / ${alturaOriginal}` }}
        role="img"
        aria-label={`Miniatura — ${titulo}. Em verde, o que está sendo editado: ${descricao}.`}
      >
        <div
          className="ifm-mm-conteudo"
          style={{
            transform: `scale(${Number(escalaConteudoX) || 1}, ${Number(escalaConteudoY) || 1})`,
            transformOrigin: origemConteudo,
          }}
        >
        {contexto.corredores.map((objeto, i) =>
          desenhar('ifm-mm-corredor', objeto, false, `corredor-${i}`)
        )}

        {contexto.salas.map((objeto, i) =>
          desenhar(
            objeto.cor === 'escada' ? 'ifm-mm-escada' : 'ifm-mm-sala',
            objeto,
            false,
            `sala-${i}`,
          )
        )}

        {contexto.paredes.map((objeto, i) =>
          desenhar(`ifm-mm-p-${objeto.dir}`, objeto, false, `parede-${i}`)
        )}

        {contexto.botoes.map((objeto, i) =>
          desenhar('ifm-mm-botao', objeto, true, `botao-${i}`)
        )}

        {alvos.filter((objeto) => !objeto.principal).map((objeto, i) =>
          desenhar('ifm-mm-alvo2', objeto, objeto.centro, `alvo-secundario-${i}`)
        )}

        {alvos.filter((objeto) => objeto.principal).map((objeto, i) => {
          if (categoria === 'elementWall') {
            return desenhar(
              `ifm-mm-alvo-parede-${objeto.direcao || 'h'}`,
              objeto,
              false,
              `alvo-principal-${i}`,
            );
          }
          const alvoEscada = categoria === 'terreoSq' && normalizar(nomeSala) === 'escada';
          return desenhar(
            alvoEscada ? 'ifm-mm-escada' :
              categoria === 'elementCorridor' ? 'ifm-mm-alvo-corredor' : 'ifm-mm-alvo',
            objeto,
            objeto.centro,
            `alvo-principal-${i}`,
          );
        })}
        </div>
      </div>

    </div>
  );
}

function lerSessaoEdicaoSala(mode) {
  try {
    const salvo = JSON.parse(sessionStorage.getItem(`ifm-room-editor-${mode}`) || 'null');
    return salvo && typeof salvo === 'object' ? salvo : null;
  } catch {
    return null;
  }
}

function RoomManager({ backSignal, onDetailChange, onDirtyChange, mode = 'edit' }) {
  // Recupera o formulário inteiro se o navegador descartar e recriar a página
  // enquanto o usuário estiver em outra aba do navegador.
  const sessaoInicial = useRef(lerSessaoEdicaoSala(mode)).current;
  // Ignora o valor que já existia quando a tela foi montada; somente um
  // incremento posterior representa um pedido real para voltar.
  const ultimoSinalVoltar = useRef(backSignal);
  const [salas, setSalas] = useState([]);
  const [fonteMapa, setFonteMapa] = useState(null);
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState('todas');
  const [erro, setErro] = useState('');
  const [carregando, setCarregando] = useState(true);
  // Na criação, o formulário nasce pronto no primeiro render. Assim a tela
  // não depende de um efeito posterior nem da leitura dos mapas para abrir.
  const [salaSelecionada, setSalaSelecionada] = useState(() => (
    sessaoInicial?.salaSelecionada ?? (mode === 'create'
      ? { nome: '', dados: {}, geo: Object.fromEntries(ORDEM.map((categoria) => [categoria, []])), andares: [], _new: true }
      : null)
  ));
  const [modelo, setModelo] = useState(() => (
    sessaoInicial?.modelo ?? (mode === 'create'
      ? modeloDaSala({ nome: '', dados: {}, geo: Object.fromEntries(ORDEM.map((categoria) => [categoria, []])), andares: [] })
      : null)
  ));
  const [aba, setAba] = useState(() => sessaoInicial?.aba || 'terreo');
  const [indices, setIndices] = useState(() => sessaoInicial?.indices || {});
  const [modeloOriginal, setModeloOriginal] = useState(() => (
    sessaoInicial?.modeloOriginal ?? (mode === 'create'
      ? structuredClone(modeloDaSala({ nome: '', dados: {}, geo: Object.fromEntries(ORDEM.map((categoria) => [categoria, []])), andares: [] }))
      : null)
  ));
  const [mensagemAcao, setMensagemAcao] = useState(() => sessaoInicial?.mensagemAcao || '');
  const [criandoNova, setCriandoNova] = useState(() => sessaoInicial?.criandoNova ?? (mode === 'create'));

  const alteracoesPendentes = Boolean(
    modelo && modeloOriginal && JSON.stringify(modelo) !== JSON.stringify(modeloOriginal)
  );

  useEffect(() => {
    try {
      const chave = `ifm-room-editor-${mode}`;
      if (!modelo || (mode === 'create' && !criandoNova)) {
        sessionStorage.removeItem(chave);
        return;
      }
      sessionStorage.setItem(chave, JSON.stringify({
        salaSelecionada, modelo, modeloOriginal, aba, indices, mensagemAcao, criandoNova,
      }));
    } catch { /* A edição continua funcionando mesmo sem sessionStorage. */ }
  }, [mode, salaSelecionada, modelo, modeloOriginal, aba, indices, mensagemAcao, criandoNova]);

  useEffect(() => {
    onDirtyChange?.(alteracoesPendentes);
  }, [alteracoesPendentes, onDirtyChange]);

  useEffect(() => {
    if (backSignal === ultimoSinalVoltar.current) return;
    ultimoSinalVoltar.current = backSignal;

    if (alteracoesPendentes && !window.confirm('Você fez alterações nesta sala que ainda não foram salvas neste dispositivo. Se voltar agora, essas alterações serão descartadas. Deseja continuar?')) return;
    setSalaSelecionada(null);
    setCriandoNova(false);
    setModelo(null);
    setModeloOriginal(null);
    try { sessionStorage.removeItem(`ifm-room-editor-${mode}`); } catch { /* ignora */ }
    onDirtyChange?.(false);
    onDetailChange?.(false);
  }, [backSignal]);

  useEffect(() => {
    const iframe = document.getElementById('legacy-site-frame');

    if (!iframe) {
      setErro('Não foi possível localizar o mapa.');
      setCarregando(false);
      return undefined;
    }

    let fontePrincipalDisponivel = false;
    let fontePrimeiroAndarDisponivel = false;
    let auxiliarCarregado = false;
    let encerrado = false;
    let tentativasPrimeiroAndar = 0;
    let temporizadorTentativa = null;

    const MAX_TENTATIVAS_PRIMEIRO_ANDAR = 50;
    const INTERVALO_TENTATIVA_MS = 100;

    const auxiliar = document.createElement('iframe');

    auxiliar.title = 'Fonte auxiliar dos dados do primeiro andar';
    auxiliar.setAttribute('aria-hidden', 'true');
    auxiliar.tabIndex = -1;
    auxiliar.style.cssText = [
      'position:fixed',
      'left:-10000px',
      'top:0',
      'width:1200px',
      'height:900px',
      'border:0',
      'visibility:hidden',
      'pointer-events:none',
    ].join(';');

    function carregarSalas() {
      if (encerrado) return;

      try {
        const principal = iframe.contentWindow?.IFMAdminSource;
        const primeiroAndar = auxiliar.contentWindow?.IFMAdminSource;

        fontePrincipalDisponivel = Boolean(principal);
        fontePrimeiroAndarDisponivel = Boolean(
          primeiroAndar?.salasPrimeiroAndar
        );

        // As duas páginas podem disponibilizar os dados em momentos diferentes.
        // Repetir a verificação evita ficar preso no carregamento se o evento load
        // ocorrer antes de IFMAdminSource estar pronto.
        if (!fontePrincipalDisponivel || !auxiliarCarregado || !fontePrimeiroAndarDisponivel) {
          if (tentativasPrimeiroAndar < MAX_TENTATIVAS_PRIMEIRO_ANDAR) {
            tentativasPrimeiroAndar += 1;
            if (!temporizadorTentativa) {
              temporizadorTentativa = window.setTimeout(() => {
                temporizadorTentativa = null;
                carregarSalas();
              }, INTERVALO_TENTATIVA_MS);
            }
            return;
          }
          setErro(!fontePrincipalDisponivel
            ? 'Não foi possível carregar os dados do mapa principal. Feche e abra novamente a área administrativa.'
            : 'Não foi possível carregar os dados do primeiro andar.');
          setCarregando(false);
          return;
        }

        tentativasPrimeiroAndar = 0;

        if (temporizadorTentativa) {
          window.clearTimeout(temporizadorTentativa);
          temporizadorTentativa = null;
        }

        const fonteCombinada = {
          ...principal,
          salasPrimeiroAndar: primeiroAndar.salasPrimeiroAndar,
          botoesPrimeiroAndar: primeiroAndar.botoesPrimeiroAndar || [],
          paredesPrimeiroAndar:
            primeiroAndar.paredesPrimeiroAndar ||
            principal.paredesPrimeiroAndar ||
            [],
        };

        setFonteMapa(fonteCombinada);
        setSalas(montarSalas(fonteCombinada));
        setErro('');
        setCarregando(false);
      } catch (error) {
        console.error('Erro ao consultar as salas:', error);
        setErro('Não foi possível acessar os dados do mapa.');
        setCarregando(false);
      }
    }

    function aoCarregarPrincipal() {
      fontePrincipalDisponivel = true;
      carregarSalas();
    }

    function aoCarregarAuxiliar() {
      auxiliarCarregado = true;
      carregarSalas();
    }

    iframe.addEventListener('load', aoCarregarPrincipal);
    auxiliar.addEventListener('load', aoCarregarAuxiliar);

    document.body.appendChild(auxiliar);

    try {
      auxiliar.src = new URL('primeiro_andar.html', iframe.src).href;
    } catch (error) {
      console.error('Erro ao abrir a fonte auxiliar:', error);
      setErro('Não foi possível abrir os dados do primeiro andar.');
      setCarregando(false);
    }

    // O mapa principal pode já estar carregado quando o painel é aberto.
    if (iframe.contentWindow?.IFMAdminSource) {
      fontePrincipalDisponivel = true;
    }

    carregarSalas();

    return () => {
      encerrado = true;

      if (temporizadorTentativa) {
        window.clearTimeout(temporizadorTentativa);
        temporizadorTentativa = null;
      }

      iframe.removeEventListener('load', aoCarregarPrincipal);
      auxiliar.removeEventListener('load', aoCarregarAuxiliar);
      auxiliar.remove();
    };
  }, []);

  useEffect(() => {
    if (modelo && (mode === 'create' || salaSelecionada)) onDetailChange?.(true);
  }, [mode, modelo, salaSelecionada, onDetailChange]);

  const salasFiltradas = useMemo(() => {
    const termo = normalizar(busca);

    return salas.filter((sala) => {
      const correspondeBusca =
        !termo ||
        normalizar(sala.nome).includes(termo) ||
        normalizar(sala.dados.local).includes(termo);

      const correspondeAndar =
        filtro === 'todas' ||
        sala.andares.includes(filtro);

      return correspondeBusca && correspondeAndar;
    });
  }, [salas, busca, filtro]);

  // Em "Todas", salas presentes nos dois andares contam uma vez por andar.
  const quantidadeExibida = salasFiltradas.reduce(
    (total, sala) =>
      total + (filtro === 'todas' ? Math.max(sala.andares.length, 1) : 1),
    0
  );

  const quantidadesFiltros = useMemo(() => {
    const terreo = salas.filter((sala) => sala.andares.includes('terreo')).length;
    const primeiro = salas.filter((sala) => sala.andares.includes('primeiro')).length;

    // "Todas" representa a soma das salas classificadas por andar.
    return { todas: terreo + primeiro, terreo, primeiro };
  }, [salas]);

  function abrirSala(sala) {
    setSalaSelecionada(sala);
    const inicial = modeloDaSala(sala);
    setModelo(inicial);
    setModeloOriginal(structuredClone(inicial));
    setMensagemAcao('');
    onDirtyChange?.(false);
    onDetailChange?.(true);
    setAba('terreo');
    setIndices({});
  }

  function atualizar(caminho, valor) {
    setModelo((atual) => {
      const copia = structuredClone(atual);
      let destino = copia;

      caminho.slice(0, -1).forEach((parte) => {
        destino = destino[parte];
      });

      destino[caminho[caminho.length - 1]] = valor;
      return copia;
    });
  }

  function atualizarGeo(categoria, indice, campo, valor) {
    setModelo((atual) => {
      const copia = structuredClone(atual);
      copia.geo[categoria][indice][campo] = valor;
      return copia;
    });
  }

  function adicionarGeo(categoria) {
    setModelo((atual) => {
      const copia = structuredClone(atual);
      copia.geo[categoria].push(novoElemento(categoria));
      return copia;
    });

    setIndices((atual) => ({
      ...atual,
      [categoria]: modelo.geo[categoria].length,
    }));
  }

  function removerGeo(categoria, indice) {
    const descricao = CATEGORIAS[categoria].botao ? 'botão' : 'quadradinho';
    if (!window.confirm(`Este ${descricao} será removido da edição da sala. Para aplicar a remoção ao mapa deste dispositivo, será necessário clicar em Salvar alterações. Deseja continuar?`)) return;

    setModelo((atual) => {
      const copia = structuredClone(atual);
      copia.geo[categoria].splice(indice, 1);
      return copia;
    });

    setIndices((atual) => ({
      ...atual,
      [categoria]: Math.max(0, indice - 1),
    }));
    setMensagemAcao(`O ${descricao} foi removido da edição. Salve as alterações para aplicar a remoção ao mapa deste dispositivo.`);
    window.alert(`O ${descricao} foi removido da edição. Para aplicar a remoção ao mapa, clique em Salvar alterações.`);
  }

  async function salvarSala() {
    if (!modelo || !salaSelecionada) return;
    const nomeNovo = String(modelo.nome || '').replace(/\s+/g, ' ').trim();
    if (!nomeNovo) { window.alert('Informe o nome da sala antes de salvar.'); return; }
    if (!window.confirm('Salvar aplicará os dados, horários e posições desta sala ao mapa e à pesquisa pública para todos os visitantes. A alteração será registrada no Supabase e no histórico. Deseja continuar?')) return;

    const chaveOriginal = salaSelecionada.nome;
    const chaveNova = nomeNovo;
    const normalizadoNovo = chaveSalaNome(chaveNova);
    const normalizadoOriginal = chaveSalaNome(chaveOriginal);

    const conflito = salas.some((sala) =>
      chaveSalaNome(sala.nome) === normalizadoNovo &&
      (criandoNova || chaveSalaNome(sala.nome) !== normalizadoOriginal),
    );
    if (conflito) {
      window.alert('Já existe uma sala com esse nome.');
      return;
    }

    const horarios = modelo.horarios.tipo === 'geral'
      ? Object.fromEntries(modelo.horarios.linhas.filter((l) => String(l.k || '').trim()).map((l) => [String(l.k).trim(), l.v ?? '']))
      : {};
    const cursos = modelo.horarios.tipo === 'cursos'
      ? modelo.horarios.cursos.map((curso) => ({
          nome: curso.nome,
          horarios: Object.fromEntries(curso.linhas.filter((l) => String(l.k || '').trim()).map((l) => [String(l.k).trim(), l.v ?? ''])),
        }))
      : [];

    try {
      const overrides = lerArmazenamento('ifm-admin-room-overrides', {});
      const entradas = Object.entries(overrides);
      const registroExistente = entradas
        .filter(([chave, registro]) =>
          chaveSalaNome(registro?.nome || chave) === normalizadoNovo && !registro?._deleted,
        )
        .map(([, registro]) => registro)
        .at(-1) || {};

      if (!criandoNova && normalizadoOriginal !== normalizadoNovo) {
        Object.keys(overrides).forEach((chave) => {
          if (chaveSalaNome(overrides[chave]?.nome || chave) === normalizadoOriginal) {
            delete overrides[chave];
          }
        });
      }

      // Remove tombstones e grafias duplicadas do nome que está sendo salvo.
      Object.keys(overrides).forEach((chave) => {
        if (chaveSalaNome(overrides[chave]?.nome || chave) === normalizadoNovo) {
          delete overrides[chave];
        }
      });

      const registroSalvo = {
        ...registroExistente,
        ...(criandoNova || registroExistente._created ? { _created: true } : {}),
        nome: chaveNova,
        nomeBotao: modelo.nome,
        ...(chaveNova !== chaveOriginal ? { _renamedFrom: chaveOriginal } : {}),
        local: modelo.local,
        descricao: modelo.descricao,
        equipamentos: modelo.equipamentos,
        observacoes: modelo.observacao,
        horarios,
        cursos,
        posicoes: structuredClone(modelo.geo),
      };
      delete registroSalvo._deleted;
      overrides[chaveNova] = registroSalvo;

      localStorage.setItem('ifm-admin-room-overrides', JSON.stringify(overrides));
      await saveCurrentMapState(criandoNova ? 'Criação da sala ' + chaveNova : 'Edição da sala ' + chaveNova);

      const iframe = document.getElementById('legacy-site-frame');
      if (iframe?.contentWindow) {
        const win = iframe.contentWindow;
        win.dispatchEvent(new win.StorageEvent('storage', { key: 'ifm-admin-room-overrides' }));
        win.dispatchEvent(new win.Event('ifm:dynamic-popups-updated'));
      }

      const foiCriacao = criandoNova;
      const atualizado = { ...salaSelecionada, _new: false, nome: chaveNova, dados: registroSalvo };
      setSalaSelecionada(atualizado);
      setCriandoNova(false);
      setModeloOriginal(structuredClone(modelo));
      if (foiCriacao) {
        try { sessionStorage.removeItem(`ifm-room-editor-${mode}`); } catch { /* ignora */ }
      }
      setMensagemAcao(foiCriacao
        ? 'Nova sala cadastrada e salva no Supabase. Adicione os quadradinhos e botões na posição do mapa e salve novamente para posicioná-la.'
        : 'Alterações salvas no Supabase e aplicadas ao mapa para todos os visitantes.');

      setSalas((atuais) => {
        let atualizadas = atuais.filter((sala) =>
          chaveSalaNome(sala.nome) !== normalizadoNovo,
        );
        if (!foiCriacao && normalizadoOriginal !== normalizadoNovo) {
          atualizadas = atualizadas.filter((sala) =>
            chaveSalaNome(sala.nome) !== normalizadoOriginal,
          );
        }
        atualizadas.push({
          nome: chaveNova,
          dados: registroSalvo,
          geo: structuredClone(modelo.geo),
          andares: [...new Set(ORDEM.filter((cat) => modelo.geo[cat]?.length).map((cat) => CATEGORIAS[cat].aba))],
        });
        return atualizadas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
      });

      if (iframe?.contentWindow) iframe.contentWindow.location.reload();
      onDirtyChange?.(false);
      window.alert(foiCriacao
        ? 'Sala cadastrada e salva no Supabase. Para fazê-la aparecer no mapa, adicione seus quadradinhos ou botões na seção Posição no mapa e salve novamente para posicioná-la.'
        : 'Alterações salvas no Supabase e aplicadas ao mapa para todos os visitantes.');
    } catch (error) {
      window.alert('Não foi possível salvar as alterações no Supabase: ' + (error.message || String(error)));
    }
  }

  function redefinirSala() {
    if (!modeloOriginal) return;
    if (!window.confirm('Redefinir descartará todas as alterações feitas no formulário desde a última abertura ou salvamento. Deseja continuar?')) return;
    const copia = structuredClone(modeloOriginal);
    setModelo(copia);
    setMensagemAcao('Os campos foram redefinidos para os últimos dados carregados.');
    window.alert('Os campos da sala foram redefinidos. Ainda é necessário salvar se quiser aplicar essa versão ao mapa.');
  }

  async function deletarSala() {
    if (!salaSelecionada) return;
    const nome = salaSelecionada.nome;
    const chaveNormalizada = chaveSalaNome(nome);
    if (!window.confirm('Deletar a sala "' + nome + '" removerá seu cadastro, todos os quadradinhos e botões associados em todos os mapas e pop-ups. A exclusão será registrada no histórico e poderá ser restaurada enquanto estiver entre os 100 registros mais recentes. Deseja continuar?')) return;

    try {
      const overrides = lerArmazenamento('ifm-admin-room-overrides', {});
      const registrosAnteriores = Object.entries(overrides)
        .filter(([chave, registro]) =>
          chaveSalaNome(registro?.nome || chave) === chaveNormalizada && !registro?._deleted,
        )
        .map(([, registro]) => registro);
      const registroAnterior = registrosAnteriores.at(-1) || {};

      Object.keys(overrides).forEach((chave) => {
        if (chaveSalaNome(overrides[chave]?.nome || chave) === chaveNormalizada) {
          delete overrides[chave];
        }
      });
      overrides[nome] = {
        nome,
        _deleted: true,
        ...(registroAnterior._renamedFrom ? { _renamedFrom: registroAnterior._renamedFrom } : {}),
        posicoes: Object.fromEntries(ORDEM.map((categoria) => [categoria, []])),
      };

      localStorage.setItem('ifm-admin-room-overrides', JSON.stringify(overrides));
      await saveCurrentMapState('Exclusão da sala ' + nome);

      const iframe = document.getElementById('legacy-site-frame');
      if (iframe?.contentWindow) {
        const win = iframe.contentWindow;
        win.dispatchEvent(new win.StorageEvent('storage', { key: 'ifm-admin-room-overrides' }));
        win.dispatchEvent(new win.Event('ifm:dynamic-popups-updated'));
      }

      setSalas((atuais) => atuais.filter((sala) => chaveSalaNome(sala.nome) !== chaveNormalizada));
      if (iframe?.contentWindow) iframe.contentWindow.location.reload();
      setSalaSelecionada(null);
      setModelo(null);
      setModeloOriginal(null);
      onDirtyChange?.(false);
      onDetailChange?.(false);
      window.alert('A sala "' + nome + '" foi removida de todos os mapas e pop-ups e a exclusão foi salva no Supabase. Ela poderá ser restaurada pelo histórico enquanto estiver entre os 100 registros mais recentes.');
    } catch (error) {
      window.alert('Não foi possível deletar a sala: ' + (error.message || String(error)));
    }
  }

  function atualizarLinha(indice, campo, valor, cursoIndice = null) {
    const caminho = cursoIndice === null
      ? ['horarios', 'linhas', indice, campo]
      : ['horarios', 'cursos', cursoIndice, 'linhas', indice, campo];

    atualizar(caminho, valor);
  }

  function adicionarLinha(cursoIndice = null) {
    if (cursoIndice === null) {
      atualizar(['horarios', 'linhas'], [
        ...modelo.horarios.linhas,
        { k: '', v: '' },
      ]);
    } else {
      const cursos = structuredClone(modelo.horarios.cursos);
      cursos[cursoIndice].linhas.push({ k: '', v: '' });
      atualizar(['horarios', 'cursos'], cursos);
    }
  }

  function removerLinha(indice, cursoIndice = null) {
    const descricao = cursoIndice === null ? 'linha de horário' : 'linha de horário do curso';
    if (!window.confirm(`Esta ${descricao} será removida da edição. Para aplicar a remoção ao mapa e ao Supabase, clique em Salvar alterações. Deseja continuar?`)) return;
    if (cursoIndice === null) {
      atualizar(
        ['horarios', 'linhas'],
        modelo.horarios.linhas.filter((_, i) => i !== indice),
      );
    } else {
      const cursos = structuredClone(modelo.horarios.cursos);
      cursos[cursoIndice].linhas.splice(indice, 1);
      atualizar(['horarios', 'cursos'], cursos);
    }
    window.alert(`A ${descricao} foi removida da edição. Clique em Salvar alterações para aplicar a mudança.`);
  }

  function removerCurso(cursoIndice) {
    if (!window.confirm('Este curso/turma e seus horários serão removidos da edição. Para aplicar a mudança ao mapa e ao Supabase, clique em Salvar alterações. Deseja continuar?')) return;
    atualizar(['horarios', 'cursos'], modelo.horarios.cursos.filter((_, i) => i !== cursoIndice));
    window.alert('O curso/turma foi removido da edição. Clique em Salvar alterações para aplicar a mudança.');
  }

  function adicionarCurso() {
    atualizar(['horarios', 'cursos'], [
      ...modelo.horarios.cursos,
      {
        nome: '',
        linhas: DIAS.map((dia) => ({ k: dia, v: '' })),
      },
    ]);
  }

  function popupOptions(categoria) {
    const config = CATEGORIAS[categoria];
    if (!config.popup) return [];

    const ids = new Set();

    const iframe = document.getElementById('legacy-site-frame');
    const source = iframe?.contentWindow?.IFMAdminSource;

    const excluidos = lerArmazenamento('ifm-admin-popup-deleted', {});
    Object.keys(source?.quadradinhosDosPopups || {}).forEach((id) => { if (!excluidos[id]) ids.add(id); });
    Object.keys(source?.botoesDosPopups || {}).forEach((id) => { if (!excluidos[id]) ids.add(id); });

    (lerArmazenamento('ifm-admin-map-elements', {}).popup || []).forEach((item) => {
      if (item?.id && !item._deleted) ids.add(item.id);
    });

    return [...ids].filter((id) => andarPopup(id) === config.aba);
  }

  if (carregando && !(mode === 'create' && salaSelecionada && modelo)) {
    return <p className="ifm-vazio">Carregando salas...</p>;
  }

  if (erro && !(mode === 'create' && salaSelecionada && modelo)) {
    return <div className="ifm-tela-aviso erro" role="alert">{erro}</div>;
  }

  if (salaSelecionada && modelo) {
    return (
      <section aria-label={criandoNova ? 'Criar sala' : 'Editar sala'}>
        <h2 className="ifm-room-editor-title">{criandoNova ? 'Nova sala' : salaSelecionada.nome}</h2>
        <p className="ifm-dica">
          {criandoNova ? 'Preencha os dados da nova sala e, na seção Posição no mapa, adicione os quadradinhos ou botões que indicarão sua localização.' : 'As alterações desta tela ainda não foram salvas. Ao clicar em Salvar alterações, elas serão gravadas no Supabase e aplicadas a todos os visitantes.'}
        </p>
        {erro && <div className="ifm-tela-aviso erro" role="alert">{erro} A identificação da sala pode ser preenchida, mas a prévia dos mapas depende do carregamento dos dados originais.</div>}

        <fieldset className="ifm-bloco">
          <legend>Identificação</legend>
          <div className="ifm-grade largo">
            <Campo
              titulo="Nome da sala"
              valor={modelo.nome}
              linhas={2}
              onChange={(valor) => atualizar(['nome'], valor)}
            />
            <Campo
              titulo="Local"
              valor={modelo.local}
              placeholder="Ex.: Sala 41 - Bloco A - Térreo"
              onChange={(valor) => atualizar(['local'], valor)}
            />
            <small className="ifm-dica ifm-room-linebreak-note">
              A quebra de linha no nome é destinada aos botões verdes do mapa, adicione ela para mudar a forma como os nomes vão aparecer nos seus respectivos botões.
            </small>
          </div>
        </fieldset>

        <fieldset className="ifm-bloco">
          <legend>Descrição e equipamentos</legend>
          <div className="ifm-grade largo ifm-room-description-fields">
            <Campo
              titulo="Descrição"
              valor={modelo.descricao}
              linhas={4}
              onChange={(valor) => atualizar(['descricao'], valor)}
            />
            <Campo
              titulo="Objetos/equipamentos"
              valor={modelo.equipamentos}
              linhas={4}
              onChange={(valor) => atualizar(['equipamentos'], valor)}
            />
            <Campo
              titulo="Observação (opcional)"
              valor={modelo.observacao}
              linhas={4}
              onChange={(valor) => atualizar(['observacao'], valor)}
            />
          </div>
        </fieldset>

        <fieldset className="ifm-bloco">
          <legend>Horários de funcionamento</legend>

          <div className="ifm-seg" role="group" aria-label="Tipo de horário">
            <button
              type="button"
              aria-pressed={modelo.horarios.tipo === 'geral'}
              onClick={() => atualizar(['horarios', 'tipo'], 'geral')}
            >
              Horário simples
            </button>
            <button
              type="button"
              aria-pressed={modelo.horarios.tipo === 'cursos'}
              onClick={() => atualizar(['horarios', 'tipo'], 'cursos')}
            >
              Por curso/turma
            </button>
          </div>

          {modelo.horarios.tipo === 'geral' ? (
            <>
              <p className="ifm-dica">
                Use "Geral" para um texto único (ex.: Sempre aberto) ou liste os dias da semana, cada um com seu horário.
              </p>

              {modelo.horarios.linhas.map((linha, indice) => (
                <div className="ifm-linha-h" key={indice}>
                  <label className="ifm-campo">
                    <span>Dia ou identificação</span>
                    <input
                      value={linha.k}
                      onChange={(event) => atualizarLinha(indice, 'k', event.target.value)}
                    />
                  </label>
                  <label className="ifm-campo">
                    <span>Horário</span>
                    <input
                      value={linha.v}
                      onChange={(event) => atualizarLinha(indice, 'v', event.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    className="ifm-btn ifm-neutro ifm-mini ifm-horario-remove"
                    onClick={() => removerLinha(indice)}
                  >
                    Remover
                  </button>
                </div>
              ))}

              <div className="ifm-horarios-acoes">
                <button
                  type="button"
                  className="ifm-btn ifm-neutro ifm-mini"
                  onClick={() => adicionarLinha()}
                >
                  + Adicionar linha
                </button>

                <button
                  type="button"
                  className="ifm-btn ifm-neutro ifm-mini"
                  onClick={() => {
                  const existentes = modelo.horarios.linhas.map((linha) => linha.k);
                  const faltantes = DIAS.filter((dia) => !existentes.includes(dia));

                  atualizar(['horarios', 'linhas'], [
                    ...modelo.horarios.linhas,
                    ...faltantes.map((dia) => ({ k: dia, v: '' })),
                  ]);
                  }}
                >
                  + Dias da semana
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="ifm-dica">
                Cada curso/turma tem seu próprio horário, como nas salas de aula dos blocos B e C.
              </p>

              {modelo.horarios.cursos.map((curso, cursoIndice) => (
                <div className="ifm-curso" key={cursoIndice}>
                  <div className="ifm-curso-topo">
                    <label className="ifm-campo">
                      <span>Nome do curso/turma</span>
                      <input
                        value={curso.nome}
                        onChange={(event) => atualizar(
                          ['horarios', 'cursos', cursoIndice, 'nome'],
                          event.target.value,
                        )}
                      />
                    </label>
                    <button
                      type="button"
                      className="ifm-btn ifm-neutro ifm-mini ifm-horario-remove"
                      onClick={() => removerCurso(cursoIndice)}
                    >
                      Remover curso
                    </button>
                  </div>

                  {curso.linhas.map((linha, indice) => (
                    <div className="ifm-linha-h" key={indice}>
                      <label className="ifm-campo">
                        <span>Dia</span>
                        <input
                          value={linha.k}
                          onChange={(event) => atualizarLinha(indice, 'k', event.target.value, cursoIndice)}
                        />
                      </label>
                      <label className="ifm-campo">
                        <span>Horário</span>
                        <input
                          value={linha.v}
                          onChange={(event) => atualizarLinha(indice, 'v', event.target.value, cursoIndice)}
                        />
                      </label>
                      <button
                        type="button"
                        className="ifm-btn ifm-neutro ifm-mini"
                        onClick={() => removerLinha(indice, cursoIndice)}
                      >
                        Remover
                      </button>
                    </div>
                  ))}

                  <button
                    type="button"
                    className="ifm-btn ifm-neutro ifm-mini"
                    onClick={() => adicionarLinha(cursoIndice)}
                  >
                    + Adicionar linha
                  </button>
                </div>
              ))}

              <button
                type="button"
                className="ifm-btn ifm-neutro ifm-mini"
                onClick={adicionarCurso}
              >
                + Adicionar curso/turma
              </button>
            </>
          )}
        </fieldset>

        <fieldset className="ifm-bloco">
          <legend>Posição no mapa</legend>

          <div className="ifm-seg" role="tablist" aria-label="Mapa">
            <button
              type="button"
              role="tab"
              aria-selected={aba === 'terreo'}
              onClick={() => setAba('terreo')}
            >
              Térreo
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={aba === 'primeiro'}
              onClick={() => setAba('primeiro')}
            >
              1º andar
            </button>
          </div>

          {ORDEM.filter((categoria) => CATEGORIAS[categoria].aba === aba).map((categoria) => {
            const config = CATEGORIAS[categoria];
            const lista = modelo.geo[categoria] || [];
            const indice = Math.min(indices[categoria] || 0, Math.max(0, lista.length - 1));
            const item = lista[indice];
            const popups = popupOptions(categoria);

            return (
              <div className={`ifm-geo ifm-geo--${categoria}`} key={categoria}>
                <div className="ifm-geo-topo">
                  <h3 className="ifm-geo-titulo">{config.titulo}</h3>

                  {lista.length > 1 && (
                    <select
                      aria-label={`Escolher elemento de ${config.titulo}`}
                      value={indice}
                      onChange={(event) => setIndices((atual) => ({
                        ...atual,
                        [categoria]: Number(event.target.value),
                      }))}
                    >
                      {lista.map((_, i) => (
                        <option value={i} key={i}>{i + 1} de {lista.length}</option>
                      ))}
                    </select>
                  )}
                </div>

                {!item ? (
                  <>
                    <p className="ifm-geo-vazio">
                      Esta sala não tem este elemento no mapa.
                    </p>
                    <button
                      type="button"
                      className="ifm-btn ifm-neutro ifm-mini"
                      onClick={() => adicionarGeo(categoria)}
                    >
                      + Adicionar
                    </button>
                  </>
                ) : (
                  <>
                    <div className={`ifm-geo-corpo ${categoria === 'terreoSq' ? 'ifm-geo-corpo--terreo-main-square' : ''}`}>
                      <MiniMap
                        source={fonteMapa}
                        categoria={categoria}
                        item={item}
                        lista={lista}
                        indice={indice}
                        nomeSala={salaSelecionada.nome}
                      />
                      <div className="ifm-geo-campos">
                        {config.popup && (
                          <label className="ifm-campo">
                            <span>Pop-up</span>
                            <select
                              value={item.popup || ''}
                              onChange={(event) => atualizarGeo(
                                categoria, indice, 'popup', event.target.value,
                              )}
                            >
                              <option value="">Selecione um pop-up</option>
                              {popups.map((id) => (
                                <option value={id} key={id}>{nomePopup(id)}</option>
                              ))}
                            </select>
                          </label>
                        )}

                        <div className="ifm-grade">
                          {[
                            ['x', 'X (%)'],
                            ['y', 'Y (%)'],
                            ['w', 'Largura (%)'],
                            ['h', 'Altura (%)'],
                            ...(config.botao ? [['fs', 'Tamanho da fonte']] : []),
                          ].map(([campo, titulo]) => (
                            <Campo
                              key={campo}
                              titulo={titulo}
                              tipo="number"
                              valor={item[campo]}
                              onChange={(valor) => atualizarGeo(categoria, indice, campo, valor)}
                            />
                          ))}
                        </div>

                        {!config.botao && (
                          <fieldset className="ifm-bordas">
                            <legend>Bordas pretas a retirar</legend>
                            <div className="ifm-bordas-lista">
                              {[
                                ['cima', 'Cima'],
                                ['direita', 'Direita'],
                                ['baixo', 'Baixo'],
                                ['esquerda', 'Esquerda'],
                              ].map(([valor, titulo]) => (
                                <label className="ifm-check" key={valor}>
                                  <input
                                    type="checkbox"
                                    checked={(item.semBorda || []).includes(valor)}
                                    onChange={(event) => {
                                      const marcadas = new Set(item.semBorda || []);

                                      if (event.target.checked) marcadas.add(valor);
                                      else marcadas.delete(valor);

                                      atualizarGeo(
                                        categoria,
                                        indice,
                                        'semBorda',
                                        ['cima', 'direita', 'baixo', 'esquerda']
                                          .filter((lado) => marcadas.has(lado)),
                                      );
                                    }}
                                  />
                                  {titulo}
                                </label>
                              ))}
                            </div>
                          </fieldset>
                        )}
                      </div>
                    </div>

                    <div className="ifm-rodape-botoes" style={{ marginTop: 12 }}>
                      <button
                        type="button"
                        className="ifm-btn ifm-neutro ifm-mini"
                        onClick={() => removerGeo(categoria, indice)}
                      >
                        Remover este elemento
                      </button>
                      <button
                        type="button"
                        className="ifm-btn ifm-neutro ifm-mini"
                        onClick={() => adicionarGeo(categoria)}
                      >
                        + Adicionar outro {config.botao ? 'botão' : 'quadradinho'}
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </fieldset>

        {mensagemAcao && <div className="ifm-tela-aviso" role="status">{mensagemAcao}</div>}
        <p className="ifm-dica">As alterações só serão aplicadas ao mapa depois de clicar em Salvar alterações. Ao salvar, serão enviadas ao Supabase e compartilhadas com todos os dispositivos.</p>
        <div className="ifm-rodape-botoes" style={{ marginTop: 16 }}>
          <button type="button" className="ifm-btn ifm-verde" onClick={salvarSala}>{criandoNova ? 'Cadastrar sala' : 'Salvar alterações'}</button>
          <button type="button" className="ifm-btn ifm-neutro" onClick={redefinirSala}>Redefinir</button>
          {!criandoNova && <button type="button" className="ifm-btn ifm-perigo" onClick={deletarSala}>Deletar sala</button>}
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Listagem de salas">
      <div className="ifm-busca-linha">
        <input
          type="search"
          value={busca}
          onChange={(event) => setBusca(event.target.value)}
          placeholder="Pesquisar sala ou local..."
          aria-label="Pesquisar sala ou local"
        />

        <div className="ifm-filtros">
          {[
            ['todas', `Todas (${quantidadesFiltros.todas})`],
            ['terreo', `Térreo (${quantidadesFiltros.terreo})`],
            ['primeiro', `1º andar (${quantidadesFiltros.primeiro})`],
          ].map(([valor, titulo]) => (
            <button
              type="button"
              key={valor}
              className={`ifm-chip ${valor === 'terreo' ? 'ifm-chip-terreo' : ''} ${valor === 'primeiro' ? 'ifm-chip-primeiro' : ''}`}
              aria-pressed={filtro === valor}
              onClick={() => setFiltro(valor)}
            >
              {titulo}
            </button>
          ))}
        </div>
      </div>

      {salasFiltradas.length === 0 ? (
        <p className="ifm-vazio">Nenhuma sala corresponde à pesquisa.</p>
      ) : (
        <ul className="ifm-lista">
          {salasFiltradas.map((sala) => (
            <li key={normalizar(sala.nome)}>
              <div
                className="ifm-sala"
                role="button"
                tabIndex={0}
                onClick={() => abrirSala(sala)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    abrirSala(sala);
                  }
                }}
              >
                <span className="ifm-sala-nome">{sala.nome}</span>

                {sala.andares.includes('terreo') && (
                  <span className="ifm-tag ifm-tag-terreo">Térreo</span>
                )}

                {sala.andares.includes('primeiro') && (
                  <span className="ifm-tag ifm-tag-primeiro">1º andar</span>
                )}

              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default RoomManager;

export { MiniMap };
