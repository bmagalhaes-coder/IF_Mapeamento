# Organização do código

O código da aplicação fica em `src/` e é separado por responsabilidade:

- `app/`: composição da aplicação, rotas e provedores globais.
- `components/`: componentes visuais reutilizáveis, sem regra de negócio específica.
- `features/`: funcionalidades organizadas por domínio, como mapa e administração.
- `hooks/`: hooks React compartilhados.
- `lib/`: configuração e clientes de bibliotecas externas.
- `services/`: acesso a dados e integrações, sem componentes visuais.
- `styles/`: estilos globais, tokens e padrões visuais.

Cada funcionalidade deve manter seus componentes, regras e tipos próximos uns dos outros. A comunicação com o Supabase ficará em `services/` e `lib/`; componentes não devem conter chamadas SQL ou credenciais.
