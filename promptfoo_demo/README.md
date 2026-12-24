# Check node.js installation
node --version
npm --version
# install promptfoo
npm install -g promptfoo
# verify installation
promptfoo --version
# create project
mkdir promptfoo-demo
cd promptfoo-demo
promptfoo init
# alternatively create project manually
promptfoo-demo/
├── .env
├── .gitignore
└── promptfooconfig.yaml
# .env :
ANTHROPIC_API_KEY=your_api_key
# .gitignore
.env
node_modules/
# create evalution config
promptfooconfig.yaml
# run evaluation
promptfoo eval --env-file .env

# promptfoo view


