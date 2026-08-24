#!/bin/bash
set -euo pipefail

# ----------------------------------------------------------------------
# Configurações
# ----------------------------------------------------------------------
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"       # Diretório raiz do projeto
PROJECT_DIR="${SCRIPT_DIR}"
OUTPUT_DIR="${SCRIPT_DIR}/temp"

# Lista dos serviços a serem processados
SERVICES=("ms-ordem-servico" "ms-estoque")

mkdir -p "${OUTPUT_DIR}"

# Função para gerar a árvore de diretórios de um caminho específico
generate_tree() {
    local dir="$1"
    if command -v tree &> /dev/null; then
        tree -I 'node_modules|dist|temp|logs|.git' --noreport --charset ascii -F "$dir"
    else
        # Fallback portável
        find "$dir" -type d \
            ! -path "*/node_modules/*" ! -path "*/dist/*" ! -path "*/temp/*" \
            ! -path "*/.git/*" ! -path "*/logs/*" \
            -print 2>/dev/null | sort | sed "s|$dir/||" | awk '
            BEGIN { print "." }
            {
                level = gsub("/","/",$0)
                indent = ""
                for (i=1; i<level; i++) indent = indent "│   "
                if (index($0,"/") == 0) printf "%s├── %s\n", indent, $0
                else {
                    split($0, parts, "/")
                    printf "%s├── %s\n", indent, parts[level]
                }
            }'
    fi
}

# Função para processar um serviço e gerar seu arquivo de contexto
process_service() {
    local service_name="$1"
    local service_dir="${PROJECT_DIR}/${service_name}"

    if [ ! -d "$service_dir" ]; then
        echo "⚠️  Diretório do serviço não encontrado: ${service_dir}" >&2
        return 1
    fi

    TIMESTAMP=$(date +%Y%m%d_%H%M%S)
    OUTPUT_FILE="${OUTPUT_DIR}/${service_name}_${TIMESTAMP}.txt"
    LATEST_FILE="${PROJECT_DIR}/${service_name}_context.txt"

    echo "📦 Gerando contexto para: ${service_name}"

    {
        echo "========== DIRETÓRIO ESTRUTURA (${service_name}) =========="
        generate_tree "${service_dir}"
        echo -e "\n"

        # Concatenar todos os arquivos relevantes dentro do diretório do serviço
        find "${service_dir}" \
            -type f \
            \( \
                -name "*.ts" -o -name "*.js" -o -name "*.json" -o -name "*.mjs" -o -name "*.md" \
                -o -name "*.yml" -o -name "*.yaml" \
                -o -name ".env" -o -name ".env.*" -o -name ".prettierrc" \
                -o -name "Dockerfile*" -o -name "*.sh" -o -name ".gitignore" \
            \) \
            ! -name "._*" \
            ! -path "*/node_modules/*" \
            ! -path "*/dist/*" \
            ! -path "*/temp/*" \
            ! -path "*/logs/*" \
            ! -path "*/.git/*" \
            ! -name "package-lock.json" \
            | sort \
            | while IFS= read -r file; do
                # Remove o prefixo do diretório do serviço para o cabeçalho (opcional)
                relative_path="${file#${service_dir}/}"
                echo "========== ${relative_path} =========="
                cat "${file}"
                echo -e "\n"
            done
    } > "${OUTPUT_FILE}"

    # Copiar para o arquivo fixo na raiz (sobrescrevendo)
    cp "${OUTPUT_FILE}" "${LATEST_FILE}"

    echo "✅ Contexto salvo: ${OUTPUT_FILE}"
    echo "✅ Cópia mais recente: ${LATEST_FILE}"
    echo ""
}

# ----------------------------------------------------------------------
# Execução principal
# ----------------------------------------------------------------------
for service in "${SERVICES[@]}"; do
    process_service "$service"
done

echo "🎉 Processamento concluído! Arquivos disponíveis em:"
echo "   - ${PROJECT_DIR}/ms-ordem-servico_context.txt"
echo "   - ${PROJECT_DIR}/ms-estoque_context.txt"
