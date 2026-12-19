build-BaithakFunction:
	./mvnw package -DskipTests
	mkdir -p "$(ARTIFACTS_DIR)"
	cp target/backend-0.0.1-SNAPSHOT.jar "$(ARTIFACTS_DIR)/function.jar"
