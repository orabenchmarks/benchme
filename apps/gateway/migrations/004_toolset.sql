-- The toolsets a workspace was minted with, as one line of whole toolset ids
-- (`common@1`, or `stays=common@1,*=native@1`). NULL serves every site its
-- default toolset. Decided once, when the workspace is created: a workspace
-- keeps the definitions it was minted with whatever the deployment's default
-- (BENCHME_TOOLSET) becomes.
ALTER TABLE core.workspaces ADD COLUMN IF NOT EXISTS toolset TEXT;
